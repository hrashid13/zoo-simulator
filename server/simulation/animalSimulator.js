const { executeQuery, executeNonQuery } = require('../database/dbConnection');

/**
 * AnimalSimulator
 * Manages animal health, feeding, and veterinary care
 */
class AnimalSimulator {
    constructor(timeController, eventLogger = null, sessionManager = null) {
        this.timeController = timeController;
        this.eventLogger = eventLogger;
        this.sessionManager = sessionManager;
        this.animals = [];
        this.lastUpdateHour = -1;
        this.fedAnimalsToday = new Set();
        this.lastVetCheckHour = -1;
        this.lastVetCheckKey = '';
    }

    /**
     * Load all animals from database
     */
    async loadAnimals() {
        console.log(`DEBUG: loadAnimals called - current count: ${this.animals.length}`);

        // Prevent loading multiple times
        if (this.animals.length > 0) {
            console.log(`Animals already loaded (${this.animals.length} animals) - skipping reload`);
            return;
        }

        try {
            // SQLite version: Use subquery with MAX to get latest health record per animal
            const result = executeQuery(`
                SELECT a.AnimalID, a.Name, a.Species, a.HabitatID,
                       COALESCE(ah.HealthScore, 85) as HealthScore,
                       COALESCE(ah.HungerLevel, 50) as HungerLevel,
                       COALESCE(ah.HappinessLevel, 75) as HappinessLevel,
                       COALESCE(ah.ActivityLevel, 60) as ActivityLevel
                FROM Animals a
                LEFT JOIN (
                    SELECT AnimalID, HealthScore, HungerLevel, HappinessLevel, ActivityLevel,
                           ROW_NUMBER() OVER (PARTITION BY AnimalID ORDER BY Timestamp DESC) as rn
                    FROM AnimalHealth
                ) ah ON a.AnimalID = ah.AnimalID AND ah.rn = 1
                WHERE a.Status = 'Active'
            `);

            console.log(`DEBUG: SQL query returned ${result.recordset.length} rows`);

            // ALWAYS replace the entire array to prevent duplicates
            this.animals = result.recordset.map(animal => ({
                AnimalID: animal.AnimalID,
                Name: animal.Name,
                Species: animal.Species,
                HabitatID: animal.HabitatID,
                HealthScore: animal.HealthScore || 85,
                HungerLevel: animal.HungerLevel || 60,
                HappinessLevel: animal.HappinessLevel || 75,
                ActivityLevel: animal.ActivityLevel || 70
            }));

            console.log(`✓ Loaded ${this.animals.length} animals successfully`);
        } catch (err) {
            console.error('Error loading animals:', err);
            this.animals = []; // Set to empty on error
        }
    }

    /**
     * Main simulation function - called every simulation tick
     */
    async simulate() {
        const currentTime = this.timeController.getCurrentTime();
        const hour = currentTime.getHours();

        // Only update once per hour
        if (hour === this.lastUpdateHour) return;
        this.lastUpdateHour = hour;

        console.log(`DEBUG: Animal simulator running for hour ${hour} - ${this.animals.length} animals`);

        // Reset daily tracking at midnight
        if (hour === 0) {
            this.fedAnimalsToday.clear();
            this.lastVetCheckKey = '';
        }

        // Check for veterinary visits every 3 hours during business hours (9, 12, 15)
        if ((hour === 9 || hour === 12 || hour === 15)) {
            await this.checkVeterinaryNeeds(currentTime);
        }

        // Update animal health every hour
      //  await this.updateAnimalHealth(currentTime);
    

	// Random animal feedings throughout the day
        if (hour >= 8 && hour < 18) {
            await this.randomFeedings(currentTime);
        }
}

/**
     * Random feeding routine - feeds random animals throughout the day
     */
    async randomFeedings(currentTime) {
        const feedingRecords = [];
        
        // Each hour, feed 10-30 random animals
        const numberOfAnimalsToFeed = Math.floor(Math.random() * 20) + 10;
        
        for (let i = 0; i < numberOfAnimalsToFeed; i++) {
            const randomAnimal = this.animals[Math.floor(Math.random() * this.animals.length)];
            
            // Check daily feeding count for this animal
            const today = currentTime.toISOString().split('T')[0];
            const feedKey = `${randomAnimal.AnimalID}-${today}`;
            
            if (!this.dailyFeedingCounts) {
                this.dailyFeedingCounts = new Map();
            }
            
            const currentCount = this.dailyFeedingCounts.get(feedKey) || 0;
            
            // Limit: 1-8 feedings per day
            if (currentCount >= 8) continue;
            
            const foodType = this.getFoodType(randomAnimal.Species);
            const quantity = this.getFoodQuantity(randomAnimal.Species);
            const cost = quantity * 2.5;
            
            // Random time within current hour
            const randomMinutes = Math.floor(Math.random() * 60);
            const feedingTime = new Date(currentTime.getTime() + randomMinutes * 60000);
            
            feedingRecords.push({
                animalID: randomAnimal.AnimalID,
                timestamp: feedingTime.toISOString(),
                foodType: foodType,
                quantity: quantity,
                cost: cost,
                sessionID: this.sessionManager?.getCurrentSessionId()
            });
            
            randomAnimal.HungerLevel = Math.min(100, randomAnimal.HungerLevel + 40);
            this.dailyFeedingCounts.set(feedKey, currentCount + 1);
        }
        
        // Batch insert all feedings
        if (feedingRecords.length > 0) {
            const { getConnection } = require('../database/dbConnection');
            const db = getConnection();
            const insertStmt = db.prepare(`
                INSERT INTO Feedings (AnimalID, Timestamp, FoodType, Quantity, Cost, SessionID)
                VALUES (?, ?, ?, ?, ?, ?)
            `);
            
            const insertMany = db.transaction((records) => {
                for (const record of records) {
                    insertStmt.run(
                        record.animalID,
                        record.timestamp,
                        record.foodType,
                        record.quantity,
                        record.cost,
                        record.sessionID
                    );
                }
            });
            
            insertMany(feedingRecords);
        }
    }
    
    /**
     * Check if any animals need veterinary care
     */
    async checkVeterinaryNeeds(currentTime) {
        const hour = currentTime.getHours();
        const checkKey = `${hour}-${currentTime.toDateString()}`;

        // Prevent checking multiple times in the same hour
        if (this.lastVetCheckKey === checkKey) {
            console.log(`DEBUG: Vet check already done for hour ${hour}`);
            return;
        }

        this.lastVetCheckKey = checkKey;

        try {
            // Get list of veterinary staff
            const vets = executeQuery(`SELECT StaffID FROM Staff WHERE Role = 'vet'`);

            if (vets.recordset.length === 0) {
                console.log('No veterinary staff available');
                return;
            }

            let visitCount = 0;

            // Only check a sample of animals to prevent thousands of visits
            const animalSample = this.animals.filter(() => Math.random() < 0.05); // 5% sample

            for (const animal of animalSample) {
                // Check if animal needs veterinary attention
                const needsVet = this.checkIfNeedsVet(animal);

                if (needsVet.needed) {
                    // Random vet from staff
                    const vet = vets.recordset[Math.floor(Math.random() * vets.recordset.length)];

                    // Schedule vet visit with some time variance
                    const visitMinutes = Math.floor(Math.random() * 180); // Within 3 hours
                    const visitTime = new Date(currentTime.getTime() + visitMinutes * 60000);

                    await this.performVetVisit(animal, visitTime, needsVet.reason, vet.StaffID);
                    visitCount++;
                }
            }

            if (this.eventLogger && visitCount > 0) {
                this.eventLogger(`${visitCount} veterinary visit${visitCount > 1 ? 's' : ''} scheduled`);
            }

        } catch (err) {
            console.error('Error checking veterinary needs:', err);
        }
    }

    /**
     * Determine if animal needs veterinary care
     */
    checkIfNeedsVet(animal) {
        // Low health score
        if (animal.HealthScore < 70) {
            return { needed: true, reason: 'Low health score - routine checkup' };
        }

        // Very low hunger (sick?)
        if (animal.HungerLevel < 30) {
            return { needed: true, reason: 'Poor appetite - health concern' };
        }

        // Very low happiness (stress?)
        if (animal.HappinessLevel < 40) {
            return { needed: true, reason: 'Low happiness - behavioral assessment' };
        }

        // Random preventive care (10% chance)
        if (Math.random() < 0.10) {
            return { needed: true, reason: 'Routine preventive care visit' };
        }

        return { needed: false, reason: null };
    }

    /**
     * Perform veterinary visit
     */
    async performVetVisit(animal, timestamp, reason, vetStaffID) {
        try {
            // Determine treatment based on reason
            let treatment = '';
            let cost = 0;

            if (reason.includes('health score')) {
                treatment = 'Physical examination, blood work, administered vitamins';
                cost = 150 + Math.random() * 100; // $150-250
                // Improve health
                animal.HealthScore = Math.min(100, animal.HealthScore + 15);
            } else if (reason.includes('appetite')) {
                treatment = 'Examination, digestive health check, dietary adjustment';
                cost = 125 + Math.random() * 75; // $125-200
                // Improve health and hunger
                animal.HealthScore = Math.min(100, animal.HealthScore + 10);
                animal.HungerLevel = Math.min(100, animal.HungerLevel + 20);
            } else if (reason.includes('happiness')) {
                treatment = 'Behavioral assessment, enrichment recommendations';
                cost = 100 + Math.random() * 50; // $100-150
                // Improve happiness
                animal.HappinessLevel = Math.min(100, animal.HappinessLevel + 20);
            } else {
                treatment = 'Routine checkup, vaccinations, health monitoring';
                cost = 100 + Math.random() * 75; // $100-175
                // Small health boost
                animal.HealthScore = Math.min(100, animal.HealthScore + 5);
            }

            executeNonQuery(
                `INSERT INTO VeterinaryVisits (AnimalID, Timestamp, Reason, Treatment, Cost, VetStaffID, SessionID)
                 VALUES (?, ?, ?, ?, ?, ?, ?)`,
                [animal.AnimalID, timestamp.toISOString(), reason, treatment, cost.toFixed(2), vetStaffID, this.sessionManager?.getCurrentSessionId()]
            );

            if (this.eventLogger) {
                this.eventLogger(`Vet visit: ${animal.Name} - ${reason}`);
            }

        } catch (err) {
            console.error(`Error performing vet visit for ${animal.Name}:`, err);
        }
    }

    /**
     * Update animal health metrics
     */
    async updateAnimalHealth(currentTime) {
        try {
            const healthRecords = [];
            
            for (const animal of this.animals) {
                // Hunger decreases over time
                animal.HungerLevel = Math.max(0, animal.HungerLevel - Math.floor(Math.random() * 8 + 2));

                // Health is affected by hunger
                if (animal.HungerLevel < 30) {
                    animal.HealthScore = Math.max(0, animal.HealthScore - Math.floor(Math.random() * 5));
                } else if (animal.HungerLevel > 70) {
                    animal.HealthScore = Math.min(100, animal.HealthScore + Math.floor(Math.random() * 2));
                }

                // Happiness fluctuates
                const happinessChange = Math.floor(Math.random() * 10) - 5;
                animal.HappinessLevel = Math.max(0, Math.min(100, animal.HappinessLevel + happinessChange));

                // Activity level based on health and happiness
                animal.ActivityLevel = Math.floor((animal.HealthScore + animal.HappinessLevel) / 2);

                // Generate random weight (150-800 lbs depending on species)
                const weight = 150 + Math.random() * 650;

                // Body temperature (97-102°F)
                const temperature = 97 + Math.random() * 5;

                // Collect health record for batch insert
                healthRecords.push({
                    animalID: animal.AnimalID,
                    timestamp: currentTime.toISOString(),
                    healthScore: animal.HealthScore,
                    weight: weight.toFixed(2),
                    hungerLevel: animal.HungerLevel,
                    happinessLevel: animal.HappinessLevel,
                    activityLevel: animal.ActivityLevel,
                    temperature: temperature.toFixed(2),
                    sessionID: this.sessionManager?.getCurrentSessionId()
                });
            }

            // Batch insert all health records at once
            if (healthRecords.length > 0) {
                const { getConnection } = require('../database/dbConnection');
		const db = getConnection();
                const insertStmt = db.prepare(`
                    INSERT INTO AnimalHealth (
                        AnimalID, Timestamp, HealthScore, Weight, HungerLevel,
                        HappinessLevel, ActivityLevel, Temperature, SessionID
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                `);

                const insertMany = db.transaction((records) => {
                    for (const record of records) {
                        insertStmt.run(
                            record.animalID,
                            record.timestamp,
                            record.healthScore,
                            record.weight,
                            record.hungerLevel,
                            record.happinessLevel,
                            record.activityLevel,
                            record.temperature,
                            record.sessionID
                        );
                    }
                });

                insertMany(healthRecords);
            }
        } catch (err) {
            console.error('Error updating animal health:', err);
        }
    }
    /**
     * Determine appropriate food type for species
     */
    getFoodType(species) {
        const carnivores = ['Lion', 'Tiger', 'Leopard', 'Jaguar', 'Cheetah', 'Wolf', 'Bear', 'Fox', 'Crocodile', 'Alligator', 'Snake', 'Eagle', 'Hawk', 'Owl'];
        const herbivores = ['Elephant', 'Giraffe', 'Zebra', 'Kangaroo', 'Koala', 'Panda', 'Deer', 'Gorilla', 'Lemur', 'Sloth'];

        for (const carnivore of carnivores) {
            if (species.toLowerCase().includes(carnivore.toLowerCase())) {
                return 'meat';
            }
        }

        for (const herbivore of herbivores) {
            if (species.toLowerCase().includes(herbivore.toLowerCase())) {
                return 'vegetation';
            }
        }

        // Check for fish eaters
        if (species.toLowerCase().includes('penguin') ||
            species.toLowerCase().includes('seal') ||
            species.toLowerCase().includes('otter') ||
            species.toLowerCase().includes('dolphin')) {
            return 'fish';
        }

        return 'mixed_diet';
    }

    /**
     * Determine food quantity based on species
     */
    getFoodQuantity(species) {
        // Large animals
        if (species.toLowerCase().includes('elephant') ||
            species.toLowerCase().includes('hippo') ||
            species.toLowerCase().includes('rhino')) {
            return 50 + Math.random() * 50; // 50-100 lbs
        }

        // Medium animals
        if (species.toLowerCase().includes('lion') ||
            species.toLowerCase().includes('tiger') ||
            species.toLowerCase().includes('bear') ||
            species.toLowerCase().includes('gorilla')) {
            return 15 + Math.random() * 20; // 15-35 lbs
        }

        // Small animals
        return 3 + Math.random() * 7; // 3-10 lbs
    }

    /**
     * Get current statistics
     */
    getStats() {
        return {
            totalAnimals: this.animals.length,
            averageHealth: this.animals.length > 0
                ? Math.round(this.animals.reduce((sum, a) => sum + a.HealthScore, 0) / this.animals.length)
                : 0,
            averageHunger: this.animals.length > 0
                ? Math.round(this.animals.reduce((sum, a) => sum + a.HungerLevel, 0) / this.animals.length)
                : 0
        };
    }
}

module.exports = AnimalSimulator;
