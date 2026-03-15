const { executeQuery, executeNonQuery } = require('../database/dbConnection');

/**
 * VisitorSimulator
 * Simulates zoo visitor arrivals, departures, and exhibit visits
 */
class VisitorSimulator {
    constructor(timeController, eventLogger = null, sessionManager = null) {
        this.timeController = timeController;
        this.eventLogger = eventLogger;
        this.sessionManager = sessionManager;
        this.habitats = [];
        this.visitorsInZoo = 0;
        this.totalTodayCount = 0;
        this.visitorTypes = ['adult', 'child', 'senior', 'member'];
        
        // Track visitors currently in zoo (for departures)
        this.currentVisitors = [];
        
        // Track last exhibit visit recording time
        this.lastExhibitVisitTime = null;
        
        // Track entrances and exits since last traffic update
        this.entrancesSinceLastUpdate = 0;
        this.exitsSinceLastUpdate = 0;
    }

    /**
     * Update habitats list (called after habitats are loaded from DB)
     */
    updateHabitats(habitats) {
        this.habitats = habitats;
    }

    /**
     * Load habitats from database
     */
    async loadHabitats() {
        try {
            const result = executeQuery(`
                SELECT HabitatID, HabitatName, HabitatType, Capacity
                FROM Habitats
            `);
            
            this.habitats = result.recordset;
            console.log(`Loaded ${this.habitats.length} habitats for exhibit tracking`);
        } catch (err) {
            console.error('Error loading habitats:', err);
        }
    }
/**
     * Get popularity multiplier based on habitat type
     */
    getExhibitPopularity(habitatType) {
        const popularExhibits = ['savanna', 'rainforest', 'jungle', 'africa'];
        const moderateExhibits = ['aquarium', 'arctic', 'desert', 'aviary'];
        const lessPopularExhibits = ['reptile', 'insect', 'nocturnal'];
        
        const type = habitatType.toLowerCase();
        
        if (popularExhibits.some(pop => type.includes(pop))) {
            return 1.5; // 50% more popular
        } else if (lessPopularExhibits.some(less => type.includes(less))) {
            return 0.6; // 40% less popular
        } else {
            return 1.0; // Average popularity
        }
    }
    /**
     * Main simulation function - called every simulation tick
     */
    async simulate() {
        const currentTime = this.timeController.getCurrentTime();
        const hour = currentTime.getHours();
        const minute = currentTime.getMinutes();
        
        // Zoo is open 8 AM - 6 PM
        if (hour >= 8 && hour < 18) {
            await this.processArrivals(currentTime);
            await this.processDepartures(currentTime);
            await this.recordExhibitVisits(currentTime);
            await this.updateTrafficTable(currentTime);
            
            // Verify counts match reality
            this.visitorsInZoo = this.currentVisitors.length;
        } else if (hour === 18 && minute === 0) {
            // At 6 PM sharp, close the zoo
            await this.closeZoo(currentTime);
            await this.generateDailySummary(currentTime);
        } else if (hour === 0 && minute === 0) {
            // Reset at midnight
            this.resetDailyStats();
        }
    }

    /**
     * Generate new visitor arrivals based on time of day
     */
    async processArrivals(currentTime) {
        const hour = currentTime.getHours();
        const minute = currentTime.getMinutes();
        
        // Only process arrivals every 5 minutes
        if (minute % 5 !== 0) return;
        
        // Arrival rate varies by time of day
        let arrivalRate = 0;
        
        if (hour === 8) {
            arrivalRate = 0.3; // Opening rush
        } else if (hour >= 9 && hour <= 14) {
            arrivalRate = 0.5; // Peak hours
        } else if (hour >= 15 && hour <= 17) {
            arrivalRate = 0.2; // Afternoon slowdown
        }
        
        // Random number of arrivals (0-20 based on rate)
        const maxArrivals = Math.floor(20 * arrivalRate);
        const numArrivals = Math.floor(Math.random() * maxArrivals) + 1;
        
        if (numArrivals === 0) return;
        
        try {
            // Determine if this is a group or individuals
            const isGroup = Math.random() < 0.3; // 30% chance of group
            
            let groupId = null;
            if (isGroup) {
                groupId = await this.createVisitorGroup(numArrivals, currentTime);
            }
            
            const counts = { adult: 0, child: 0, senior: 0, member: 0 };
            const visitorIds = [];
            
            for (let i = 0; i < numArrivals; i++) {
                const visitorType = this.selectVisitorType();
                const ticketPrice = this.getTicketPrice(visitorType, currentTime);
                
                const result = executeNonQuery(
                    `INSERT INTO Visitors (VisitDate, ArrivalTime, VisitorType, TicketPrice, GroupID, ZipCode, SessionID)
                     VALUES (?, ?, ?, ?, ?, ?, ?)`,
                    [
                        currentTime.toISOString().split('T')[0],
                        currentTime.toISOString(),
                        visitorType,
                        ticketPrice,
                        groupId,
                        this.generateZipCode(),
                        this.sessionManager?.getCurrentSessionId()
                    ]
                );
                
                const visitorId = result.lastID;
                visitorIds.push(visitorId);
                counts[visitorType]++;
                
                // Add to current visitors for tracking departures
                this.currentVisitors.push({
                    visitorId: visitorId,
                    arrivalTime: currentTime,
                    visitorType: visitorType
                });
            }
            
            this.visitorsInZoo += numArrivals;
            this.totalTodayCount += numArrivals;
            this.entrancesSinceLastUpdate += numArrivals; // Track for VisitorTraffic
            
            // Log event
            if (this.eventLogger) {
                const summary = Object.entries(counts)
                    .filter(([type, count]) => count > 0)
                    .map(([type, count]) => `${count} ${type}${count > 1 ? 's' : ''}`)
                    .join(', ');
                this.eventLogger(`${numArrivals} visitor${numArrivals > 1 ? 's' : ''} arrived (${summary})`);
            }
            
        } catch (err) {
            console.error('Error processing arrivals:', err);
        }
    }

    /**
     * Process visitor departures based on stay duration
     */
    async processDepartures(currentTime) {
        if (this.currentVisitors.length === 0) return;
        
        const minute = currentTime.getMinutes();
        
        // Only process departures every 5 minutes
        if (minute % 5 !== 0) return;
        
        try {
            const departures = [];
            const remainingVisitors = [];
            
            for (const visitor of this.currentVisitors) {
                const stayDuration = (currentTime - visitor.arrivalTime) / (1000 * 60); // minutes
                const averageStay = 180; // 3 hours average
                const stayProbability = Math.min(stayDuration / averageStay, 1);
                
                if (Math.random() < stayProbability * 0.2) { // 20% chance if past average
                    departures.push(visitor);
                } else {
                    remainingVisitors.push(visitor);
                }
            }
            
            if (departures.length > 0) {
                for (const visitor of departures) {
                    executeNonQuery(
                        `UPDATE Visitors SET DepartureTime = ? WHERE VisitorID = ?`,
                        [currentTime.toISOString(), visitor.visitorId]
                    );
                }
                
                this.currentVisitors = remainingVisitors;
                this.visitorsInZoo = Math.max(0, this.visitorsInZoo - departures.length);
                this.exitsSinceLastUpdate += departures.length; // Track for VisitorTraffic
                
                if (this.eventLogger) {
                    this.eventLogger(`${departures.length} visitor${departures.length > 1 ? 's' : ''} departed`);
                }
            }
        } catch (err) {
            console.error('Error processing departures:', err);
        }
    }

    /**
     * Close the zoo and force all remaining visitors to leave
     */
    async closeZoo(currentTime) {
        if (this.currentVisitors.length === 0) return;
        
        try {
            for (const visitor of this.currentVisitors) {
                executeNonQuery(
                    `UPDATE Visitors SET DepartureTime = ? WHERE VisitorID = ?`,
                    [currentTime.toISOString(), visitor.visitorId]
                );
            }
            
            const departedCount = this.currentVisitors.length;
            this.currentVisitors = [];
            this.visitorsInZoo = 0;
            
            if (this.eventLogger) {
                this.eventLogger(`Zoo closed - ${departedCount} remaining visitors departed`);
            }
        } catch (err) {
            console.error('Error closing zoo:', err);
        }
    }

    /**
     * Record exhibit visits every 10 minutes
     */
    async recordExhibitVisits(currentTime) {
        const minute = currentTime.getMinutes();
        
        // Record every 10 minutes
        if (minute % 10 !== 0) return;
        
        console.log(`Attempting to record exhibit visits - Visitors: ${this.visitorsInZoo}, Habitats: ${this.habitats.length}`);
        
        // Prevent duplicate recordings at the same time
        const timeKey = currentTime.toISOString();
        if (this.lastExhibitVisitTime === timeKey) {
            console.log('   Skipping - already recorded at this time');
            return;
        }
        this.lastExhibitVisitTime = timeKey;

        if (this.visitorsInZoo === 0 || this.habitats.length === 0) {
            console.log('   Skipping - no visitors or no habitats');
            return;
        }

        try {
            let recordedCount = 0;
            for (const habitat of this.habitats) {
                // Estimate visitors at each habitat with popularity modifier
                const popularityMultiplier = this.getExhibitPopularity(habitat.HabitatType);
                const baseVisitors = Math.floor(this.visitorsInZoo * 0.15 * popularityMultiplier);
                const variance = Math.floor(baseVisitors * 1.5); // Increased variance
                const visitorCount = Math.max(0, baseVisitors + Math.floor(Math.random() * variance * 2) - variance);

                if (visitorCount > 0) {
                    // Average dwell time: 5-20 minutes depending on exhibit
                    const dwellTime = Math.floor(Math.random() * 15) + 5;

                    executeNonQuery(
                        `INSERT INTO ExhibitVisits (HabitatID, Timestamp, VisitorCount, AverageDwellTime, SessionID)
                         VALUES (?, ?, ?, ?, ?)`,
                        [habitat.HabitatID, currentTime.toISOString(), visitorCount, dwellTime, this.sessionManager?.getCurrentSessionId()]
                    );
                    recordedCount++;
                }
            }
            console.log(`   ✓ Recorded ${recordedCount} exhibit visits out of ${this.habitats.length} habitats`);
        } catch (err) {
            console.error('Error recording exhibit visits:', err);
        }
    }

    /**
     * Generate daily summary at closing time (6 PM)
     */
    async generateDailySummary(currentTime) {
        try {
            const date = currentTime.toISOString().split('T')[0];
            const sessionId = this.sessionManager?.getCurrentSessionId();
            
            // Get visitor counts by type FOR THIS SESSION
            // SQLite uses CASE WHEN differently - no need for SUM(CASE...)
            const visitorStats = executeQuery(
                `SELECT 
                    COUNT(*) as TotalVisitors,
                    SUM(CASE WHEN VisitorType = 'adult' THEN 1 ELSE 0 END) as AdultCount,
                    SUM(CASE WHEN VisitorType = 'child' THEN 1 ELSE 0 END) as ChildCount,
                    SUM(CASE WHEN VisitorType = 'senior' THEN 1 ELSE 0 END) as SeniorCount,
                    SUM(CASE WHEN VisitorType = 'member' THEN 1 ELSE 0 END) as MemberCount,
                    SUM(TicketPrice) as TotalRevenue,
                    AVG(CASE WHEN DepartureTime IS NOT NULL 
                        THEN (julianday(DepartureTime) - julianday(ArrivalTime)) * 24 * 60
                        ELSE NULL END) as AvgStayDuration
                FROM Visitors
                WHERE VisitDate = ? AND SessionID = ?`,
                [date, sessionId]
            );
            
            const stats = visitorStats.recordset[0];
            
            // Generate random weather
            const weatherConditions = ['sunny', 'cloudy', 'partly cloudy', 'rainy'];
            const weather = weatherConditions[Math.floor(Math.random() * weatherConditions.length)];
            const temperature = Math.floor(Math.random() * 30) + 55; // 55-85°F
            
            // Check if summary already exists for today AND this session
            const existing = executeQuery(
                `SELECT SummaryID FROM DailyVisitorSummary WHERE Date = ? AND SessionID = ?`,
                [date, sessionId]
            );
            
            if (existing.recordset.length > 0) {
                // Update existing
                executeNonQuery(
                    `UPDATE DailyVisitorSummary
                     SET TotalVisitors = ?, AdultCount = ?, ChildCount = ?, SeniorCount = ?,
                         MemberCount = ?, TotalRevenue = ?, AverageStayDuration = ?,
                         WeatherCondition = ?, Temperature = ?
                     WHERE Date = ? AND SessionID = ?`,
                    [
                        stats.TotalVisitors, stats.AdultCount, stats.ChildCount, stats.SeniorCount,
                        stats.MemberCount, stats.TotalRevenue, Math.round(stats.AvgStayDuration || 0),
                        weather, temperature, date, sessionId
                    ]
                );
            } else {
                // Insert new
                executeNonQuery(
                    `INSERT INTO DailyVisitorSummary (
                        Date, TotalVisitors, AdultCount, ChildCount, SeniorCount, MemberCount,
                        TotalRevenue, AverageStayDuration, WeatherCondition, Temperature, SessionID
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                    [
                        date, stats.TotalVisitors, stats.AdultCount, stats.ChildCount,
                        stats.SeniorCount, stats.MemberCount, stats.TotalRevenue,
                        Math.round(stats.AvgStayDuration || 0), weather, temperature, sessionId
                    ]
                );
            }
            
            if (this.eventLogger) {
                this.eventLogger(`Daily summary generated: ${stats.TotalVisitors} visitors, $${stats.TotalRevenue.toFixed(2)} revenue`);
            }
            
        } catch (err) {
            console.error('Error generating daily summary:', err);
        }
    }

    /**
     * Update VisitorTraffic table
     */
    async updateTrafficTable(currentTime) {
        try {
            executeNonQuery(
                `INSERT INTO VisitorTraffic (
                    Timestamp, TotalVisitorsInZoo, NewEntrances, Exits,
                    WeatherCondition, Temperature, SessionID
                ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
                [
                    currentTime.toISOString(),
                    this.visitorsInZoo,
                    this.entrancesSinceLastUpdate,
                    this.exitsSinceLastUpdate,
                    'sunny',
                    Math.floor(Math.random() * 20) + 65,
                    this.sessionManager?.getCurrentSessionId()
                ]
            );
            
            // Reset counters after recording
            this.entrancesSinceLastUpdate = 0;
            this.exitsSinceLastUpdate = 0;
        } catch (err) {
            console.error('Error updating traffic table:', err);
        }
    }

    /**
     * Create a visitor group
     */
    async createVisitorGroup(size, date) {
        try {
            const groupTypes = ['family', 'school_trip', 'tour_group'];
            const groupType = groupTypes[Math.floor(Math.random() * groupTypes.length)];
            
            const result = executeNonQuery(
                `INSERT INTO VisitorGroups (GroupSize, VisitDate, GroupType) VALUES (?, ?, ?)`,
                [size, date.toISOString().split('T')[0], groupType]
            );
            
            return result.lastID;
        } catch (err) {
            console.error('Error creating visitor group:', err);
            return null;
        }
    }

    /**
     * Select visitor type with realistic distribution
     */
    selectVisitorType() {
        const rand = Math.random();
        if (rand < 0.45) return 'adult';
        if (rand < 0.70) return 'child';
        if (rand < 0.85) return 'senior';
        return 'member';
    }

    /**
     * Get ticket price based on visitor type and season
     */
    getTicketPrice(visitorType, date) {
        const prices = {
            adult: 25.00,
            child: 15.00,
            senior: 20.00,
            member: 0.00
        };
        return prices[visitorType] || 25.00;
    }

    /**
     * Generate random US zip code
     */
    generateZipCode() {
        return String(Math.floor(Math.random() * 90000) + 10000);
    }

    /**
     * Get current statistics
     */
    getStats() {
        return {
            visitorsInZoo: this.visitorsInZoo,
            totalToday: this.totalTodayCount
        };
    }

    /**
     * Reset daily counters (called at midnight)
     */
    resetDailyStats() {
        this.totalTodayCount = 0;
        this.currentVisitors = [];
        this.visitorsInZoo = 0;
        this.lastExhibitVisitTime = null;
        this.entrancesSinceLastUpdate = 0;
        this.exitsSinceLastUpdate = 0;
    }

    /**
     * Alias for resetDailyStats - for compatibility
     */
    resetDaily() {
        this.resetDailyStats();
    }
}

module.exports = VisitorSimulator;
