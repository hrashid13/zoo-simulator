// dbClearToday.js - Helper function to clear all today's simulation data
const db = require('./dbConnection');

/**
 * Clear all simulation data for today's date
 * This includes visitors, sales, animal events, health records, etc.
 */
async function clearTodayData() {
    try {
        const today = new Date().toISOString().split('T')[0];
        console.log(`\n🗑️ Clearing all simulation data for ${today}...`);

        // Clear visitors
        const visitorsStmt = db.prepare('DELETE FROM Visitors WHERE DATE(VisitDate) = ?');
        const visitorsResult = visitorsStmt.run(today);
        console.log(`   Cleared ${visitorsResult.changes} visitors`);

        // Clear sales
        const salesStmt = db.prepare('DELETE FROM Sales WHERE DATE(Timestamp) = ?');
        const salesResult = salesStmt.run(today);
        console.log(`   Cleared ${salesResult.changes} sales records`);

        // Clear exhibit visits
        const exhibitStmt = db.prepare('DELETE FROM ExhibitVisits WHERE DATE(Timestamp) = ?');
        const exhibitResult = exhibitStmt.run(today);
        console.log(`   Cleared ${exhibitResult.changes} exhibit visits`);

        // Clear visitor traffic
        const trafficStmt = db.prepare('DELETE FROM VisitorTraffic WHERE DATE(Timestamp) = ?');
        const trafficResult = trafficStmt.run(today);
        console.log(`   Cleared ${trafficResult.changes} traffic records`);

        // Clear daily visitor summary
        const summaryStmt = db.prepare('DELETE FROM DailyVisitorSummary WHERE DATE(Date) = ?');
        const summaryResult = summaryStmt.run(today);
        console.log(`   Cleared ${summaryResult.changes} daily summaries`);

        // Clear feedings
        const feedingsStmt = db.prepare('DELETE FROM Feedings WHERE DATE(Timestamp) = ?');
        const feedingsResult = feedingsStmt.run(today);
        console.log(`   Cleared ${feedingsResult.changes} feeding records`);

        // Clear vet visits
        const vetStmt = db.prepare('DELETE FROM VeterinaryVisits WHERE DATE(Timestamp) = ?');
        const vetResult = vetStmt.run(today);
        console.log(`   Cleared ${vetResult.changes} vet visits`);

        // Clear animal health records
        const healthStmt = db.prepare('DELETE FROM AnimalHealth WHERE DATE(Timestamp) = ?');
        const healthResult = healthStmt.run(today);
        console.log(`   Cleared ${healthResult.changes} health records`);

        console.log(' All simulation data cleared for today\n');
        return true;
    } catch (err) {
        console.error(' Error clearing today\'s data:', err.message);
        return false;
    }
}

module.exports = { clearTodayData };
