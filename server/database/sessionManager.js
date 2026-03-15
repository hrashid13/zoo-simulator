// sessionManager.js - Manages simulation sessions
const { executeQuery, executeNonQuery, getConnection } = require('./dbConnection');

class SessionManager {
    constructor(timeController = null) {
        this.timeController = timeController;
        this.currentSessionId = null;
        this.sessionStartDate = null;
    }

    /**
     * Create a new session
     */
    async createSession() {
        try {
            // Use simulation time if available, otherwise use real time
            const startDate = this.timeController ? this.timeController.getCurrentTime() : new Date();

            // SQLite doesn't support OUTPUT INSERTED, so we use lastInsertRowid
            const result = executeNonQuery(
                `INSERT INTO SimulationSessions (StartDate, TotalDays, TotalVisitors, TotalRevenue)
                 VALUES (?, 0, 0, 0)`,
                [startDate.toISOString()]
            );

            this.currentSessionId = result.lastID;
            this.sessionStartDate = startDate;

            console.log(`\n✓ Created new simulation session: Session ID ${this.currentSessionId}`);
            console.log(`   Started at: ${startDate.toLocaleString()}\n`);

            return this.currentSessionId;
        } catch (err) {
            console.error('Error creating session:', err.message);
            throw err;
        }
    }

    /**
     * End the current session and calculate totals from database
     */
    async endSession() {
        if (!this.currentSessionId) {
            console.log('No active session to end');
            return;
        }

        try {
            // Use simulation time if available, otherwise use real time
            const endDate = this.timeController ? this.timeController.getCurrentTime() : new Date();

            // Calculate total days simulated (simulation days, not real days)
            const daysDiff = Math.ceil((endDate - this.sessionStartDate) / (1000 * 60 * 60 * 24));

            // Query database for actual totals for this session
            const visitorResult = executeQuery(
                `SELECT COUNT(*) as TotalVisitors, COALESCE(SUM(TicketPrice), 0) as TotalRevenue
                 FROM Visitors
                 WHERE SessionID = ?`,
                [this.currentSessionId]
            );

            const totalVisitors = visitorResult.recordset[0].TotalVisitors || 0;
            const totalRevenue = visitorResult.recordset[0].TotalRevenue || 0;

            executeNonQuery(
                `UPDATE SimulationSessions
                 SET EndDate = ?,
                     TotalDays = ?,
                     TotalVisitors = ?,
                     TotalRevenue = ?
                 WHERE SessionID = ?`,
                [endDate.toISOString(), daysDiff, totalVisitors, totalRevenue, this.currentSessionId]
            );

            console.log(`\n✓ Ended simulation session: Session ID ${this.currentSessionId}`);
            console.log(`   Duration: ${daysDiff} day(s)`);
            console.log(`   Total Visitors: ${totalVisitors}`);
            console.log(`   Total Revenue: $${totalRevenue.toFixed(2)}\n`);

            const endedSessionId = this.currentSessionId;
            this.currentSessionId = null;
            this.sessionStartDate = null;

            return endedSessionId;
        } catch (err) {
            console.error('Error ending session:', err.message);
            throw err;
        }
    }

    /**
     * Get current session ID
     */
    getCurrentSessionId() {
        return this.currentSessionId;
    }

    /**
     * Check if there's an active session
     */
    hasActiveSession() {
        return this.currentSessionId !== null;
    }

    /**
     * Add notes to the current session
     */
    async addNotes(notes) {
        if (!this.currentSessionId) return;

        try {
            executeNonQuery(
                `UPDATE SimulationSessions
                 SET Notes = ?
                 WHERE SessionID = ?`,
                [notes, this.currentSessionId]
            );
        } catch (err) {
            console.error('Error adding notes to session:', err.message);
        }
    }
}

module.exports = SessionManager;
