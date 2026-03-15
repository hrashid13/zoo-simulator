// =============================================
// Example: Generate Simulation Summary Report
// Shows how to use the report generator
// =============================================

const SimulationSummaryReport = require('./simulation-summary-report');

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

async function generateAndDisplayReport(sessionId) {
    try {
        console.log(`\nGenerating report for Session ${sessionId}...\n`);
        
        const reporter = new SimulationSummaryReport(dbConfig);
        
        // Generate the report data
        const report = await reporter.generateReport(sessionId);
        
        // Display as text in console
        console.log(reporter.formatAsText(report));
        
        // Optionally save HTML version to file
        const fs = require('fs');
        const htmlReport = reporter.formatAsHTML(report);
        const filename = `zoo_simulation_report_session_${sessionId}.html`;
        fs.writeFileSync(filename, htmlReport);
        
        console.log(`\nHTML report saved to: ${filename}`);
        console.log('Open this file in a browser to view the formatted report.');
        
        return report;
        
    } catch (error) {
        console.error('Error generating report:', error.message);
        throw error;
    }
}

// Example usage
if (require.main === module) {
    // Get session ID from command line or use default
    const sessionId = process.argv[2] ? parseInt(process.argv[2]) : 1;
    
    generateAndDisplayReport(sessionId)
        .then(() => {
            console.log('\n✓ Report generation complete!');
            process.exit(0);
        })
        .catch(error => {
            console.error('\n✗ Report generation failed:', error);
            process.exit(1);
        });
}

module.exports = { generateAndDisplayReport };
