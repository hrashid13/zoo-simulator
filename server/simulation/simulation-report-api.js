// =============================================
// API Endpoints for Simulation Summary Reports
// Add these to your Express server
// =============================================

const express = require('express');
const SimulationSummaryReport = require('./simulation-summary-report');

// Initialize router
const router = express.Router();

// Your database configuration
const dbConfig = {
    user: 'your_username',
    password: 'your_password',
    server: 'localhost',
    database: 'ZooSimulationDB',
    options: {
        encrypt: false,
        trustServerCertificate: true
    }
};

/**
 * POST /api/simulation/end
 * End a simulation session and generate summary report
 */
router.post('/simulation/end', async (req, res) => {
    try {
        const { sessionId } = req.body;
        
        if (!sessionId) {
            return res.status(400).json({ 
                error: 'Session ID is required' 
            });
        }

        // End the simulation (update EndDate in SimulationSessions)
        const sql = require('mssql');
        const pool = await sql.connect(dbConfig);
        
        await pool.request()
            .input('sessionId', sql.Int, sessionId)
            .query(`
                UPDATE SimulationSessions 
                SET EndDate = GETDATE() 
                WHERE SessionID = @sessionId AND EndDate IS NULL
            `);
        
        await pool.close();
        
        // Generate the report
        const reporter = new SimulationSummaryReport(dbConfig);
        const report = await reporter.generateReport(sessionId);
        
        res.json({
            success: true,
            message: 'Simulation ended successfully',
            report: report
        });
        
    } catch (error) {
        console.error('Error ending simulation:', error);
        res.status(500).json({ 
            error: 'Failed to end simulation',
            message: error.message 
        });
    }
});

/**
 * GET /api/simulation/report/:sessionId
 * Get summary report for a specific session
 */
router.get('/simulation/report/:sessionId', async (req, res) => {
    try {
        const sessionId = parseInt(req.params.sessionId);
        
        if (isNaN(sessionId)) {
            return res.status(400).json({ 
                error: 'Invalid session ID' 
            });
        }

        const reporter = new SimulationSummaryReport(dbConfig);
        const report = await reporter.generateReport(sessionId);
        
        res.json(report);
        
    } catch (error) {
        console.error('Error getting report:', error);
        res.status(500).json({ 
            error: 'Failed to generate report',
            message: error.message 
        });
    }
});

/**
 * GET /api/simulation/report/:sessionId/html
 * Get HTML formatted report for a specific session
 */
router.get('/simulation/report/:sessionId/html', async (req, res) => {
    try {
        const sessionId = parseInt(req.params.sessionId);
        
        if (isNaN(sessionId)) {
            return res.status(400).json({ 
                error: 'Invalid session ID' 
            });
        }

        const reporter = new SimulationSummaryReport(dbConfig);
        const report = await reporter.generateReport(sessionId);
        const html = reporter.formatAsHTML(report);
        
        res.setHeader('Content-Type', 'text/html');
        res.send(html);
        
    } catch (error) {
        console.error('Error generating HTML report:', error);
        res.status(500).send('<h1>Error generating report</h1><p>' + error.message + '</p>');
    }
});

/**
 * GET /api/simulation/sessions
 * Get list of all simulation sessions
 */
router.get('/simulation/sessions', async (req, res) => {
    try {
        const sql = require('mssql');
        const pool = await sql.connect(dbConfig);
        
        const result = await pool.request().query(`
            SELECT 
                SessionID,
                StartDate,
                EndDate,
                TotalDays,
                TotalRevenue,
                CASE 
                    WHEN EndDate IS NULL THEN 'Active'
                    ELSE 'Completed'
                END AS Status
            FROM SimulationSessions
            ORDER BY SessionID DESC
        `);
        
        await pool.close();
        
        res.json({
            sessions: result.recordset
        });
        
    } catch (error) {
        console.error('Error getting sessions:', error);
        res.status(500).json({ 
            error: 'Failed to get sessions',
            message: error.message 
        });
    }
});

module.exports = router;
