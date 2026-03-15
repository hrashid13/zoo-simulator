// salesSimulator.js - Simulates visitor purchases at zoo locations
const { executeQuery, executeNonQuery } = require('../database/dbConnection');

class SalesSimulator {
    constructor(timeController, sessionManager = null) {
        this.timeController = timeController;
        this.sessionManager = sessionManager;
        this.locations = [];
        this.totalRevenue = 0;
        this.salesToday = 0;
    }

    /**
     * Load all active locations from database
     */
    async loadLocations() {
        try {
            const query = `
                SELECT LocationID, LocationName, LocationType, HabitatID, Status
                FROM Locations
                WHERE Status = 'Active'
            `;
            
            const result = await executeQuery(query);
            this.locations = result.recordset;
            
            console.log(`Loaded ${this.locations.length} sales locations`);
            
        } catch (err) {
            console.error('Error loading locations:', err.message);
        }
    }

    /**
     * Determine if a sale should occur (probability-based)
     */
    shouldGenerateSale() {
        const hour = this.timeController.getHour();
        
        // No sales when zoo is closed
        if (hour < 9 || hour >= 18) return false;
        
        // Higher probability during lunch time and peak hours
        let probability = 0.05; // 5% base chance per minute
        
        if (hour >= 11 && hour <= 13) probability = 0.15; // Lunch time
        if (hour >= 14 && hour <= 16) probability = 0.10; // Afternoon
        
        return Math.random() < probability;
    }

    /**
     * Get random location
     */
    getRandomLocation() {
        return this.locations[Math.floor(Math.random() * this.locations.length)];
    }

    /**
     * Generate sale amount based on location type
     */
    generateSaleAmount(locationType) {
        let min, max;
        
        switch(locationType) {
            case 'gift_shop':
                min = 15;
                max = 150;
                break;
            case 'concession_stand':
                min = 8;
                max = 45;
                break;
            case 'photo_booth':
                min = 20;
                max = 35;
                break;
            case 'ticket_booth':
                min = 25;
                max = 55;
                break;
            default:
                min = 10;
                max = 50;
        }
        
        return Math.round((min + Math.random() * (max - min)) * 100) / 100;
    }

    /**
     * Get random visitor type
     */
    getRandomVisitorType() {
        const rand = Math.random();
        if (rand < 0.50) return 'adult';
        if (rand < 0.80) return 'child';
        if (rand < 0.95) return 'senior';
        return 'member';
    }

    /**
     * Get most recent visitor ID (simplified - in reality would track specific visitors)
     */
    async getRecentVisitorId() {
        try {
            const query = `
                SELECT VisitorID 
                FROM Visitors 
                WHERE DepartureTime IS NULL
                ORDER BY ArrivalTime DESC
                LIMIT 1
            `;
            
            const result = await executeQuery(query);
            return result.recordset[0]?.VisitorID || null;
        } catch (err) {
            return null;
        }
    }

    /**
     * Record a sale in the database
     */
    async recordSale(location, amount, visitorType, visitorId) {
        try {
            const currentTime = this.timeController.getCurrentTime();
            
            const query = `
                INSERT INTO Sales (Timestamp, SaleType, Amount, LocationID, VisitorID, VisitorType, SessionID)
                VALUES (?, ?, ?, ?, ?, ?, ?)
            `;
            
            await executeNonQuery(query, [
                currentTime.toISOString(),
                location.LocationType,
                amount,
                location.LocationID,
                visitorId,
                visitorType,
                this.sessionManager?.getCurrentSessionId()
            ]);

            this.totalRevenue += amount;
            this.salesToday++;

            const locationName = location.LocationName.replace(' Gift Shop', '').replace(' Snack', '').replace(' Cafe', '');
            console.log(`  Purchase at ${locationName}: $${amount.toFixed(2)} (${location.LocationType})`);

        } catch (err) {
            console.error('Error recording sale:', err.message);
        }
    }

    /**
     * Main simulation tick
     */
    async simulate() {
        // Only process sales if locations are loaded
        if (this.locations.length === 0) return;
        
        // Check if a sale should occur
        if (this.shouldGenerateSale()) {
            const location = this.getRandomLocation();
            const amount = this.generateSaleAmount(location.LocationType);
            const visitorType = this.getRandomVisitorType();
            const visitorId = await this.getRecentVisitorId();
            
            await this.recordSale(location, amount, visitorType, visitorId);
        }
    }

    /**
     * Get statistics
     */
    getStats() {
        return {
            totalRevenue: Math.round(this.totalRevenue * 100) / 100,
            salesToday: this.salesToday
        };
    }

    /**
     * Reset daily counters
     */
    resetDaily() {
        this.salesToday = 0;
        this.totalRevenue = 0;
        console.log('Daily sales counters reset');
    }
}

module.exports = SalesSimulator;
