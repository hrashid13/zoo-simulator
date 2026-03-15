// =============================================
// Simulation Summary Report Generator
// Generates comprehensive reports when simulation ends
// =============================================

const sql = require('mssql');

class SimulationSummaryReport {
    constructor(dbConfig) {
        this.dbConfig = dbConfig;
    }

    /**
     * Generate complete summary report for a simulation session
     * @param {number} sessionId - The session ID to generate report for
     * @returns {Object} Complete summary with session stats and daily breakdowns
     */
    async generateReport(sessionId) {
        try {
            const pool = await sql.connect(this.dbConfig);

            // Get session summary
            const sessionSummary = await this.getSessionSummary(pool, sessionId);
            
            // Get daily breakdowns
            const dailyBreakdowns = await this.getDailyBreakdowns(pool, sessionId);

            // Calculate additional statistics
            const statistics = this.calculateStatistics(sessionSummary, dailyBreakdowns);

            await pool.close();

            return {
                sessionInfo: sessionSummary,
                dailyBreakdowns: dailyBreakdowns,
                statistics: statistics,
                generatedAt: new Date().toISOString()
            };

        } catch (error) {
            console.error('Error generating simulation report:', error);
            throw error;
        }
    }

    /**
     * Get session-level summary data
     */
    async getSessionSummary(pool, sessionId) {
        const query = `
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
            WHERE SessionID = @sessionId
        `;

        const result = await pool.request()
            .input('sessionId', sql.Int, sessionId)
            .query(query);

        if (result.recordset.length === 0) {
            throw new Error(`Session ${sessionId} not found`);
        }

        return result.recordset[0];
    }

    /**
     * Get daily visitor summaries for the session
     */
    async getDailyBreakdowns(pool, sessionId) {
        const query = `
            SELECT 
                Date,
                TotalVisitors,
                AdultCount,
                ChildCount,
                SeniorCount,
                MemberCount,
                TotalRevenue,
                AverageStayDuration,
                WeatherCondition,
                Temperature,
                SpecialEvent
            FROM DailyVisitorSummary
            WHERE SessionID = @sessionId
            ORDER BY Date ASC
        `;

        const result = await pool.request()
            .input('sessionId', sql.Int, sessionId)
            .query(query);

        return result.recordset;
    }

    /**
     * Calculate additional statistics from the data
     */
    calculateStatistics(sessionSummary, dailyBreakdowns) {
        if (dailyBreakdowns.length === 0) {
            return {
                averageDailyVisitors: 0,
                averageDailyRevenue: 0,
                peakDay: null,
                slowestDay: null,
                totalVisitors: 0,
                revenuePerVisitor: 0
            };
        }

        const totalVisitors = dailyBreakdowns.reduce((sum, day) => sum + day.TotalVisitors, 0);
        const averageDailyVisitors = Math.round(totalVisitors / dailyBreakdowns.length);
        const averageDailyRevenue = sessionSummary.TotalRevenue / dailyBreakdowns.length;

        // Find peak and slowest days
        const peakDay = dailyBreakdowns.reduce((max, day) => 
            day.TotalVisitors > max.TotalVisitors ? day : max
        );

        const slowestDay = dailyBreakdowns.reduce((min, day) => 
            day.TotalVisitors < min.TotalVisitors ? day : min
        );

        const revenuePerVisitor = totalVisitors > 0 
            ? sessionSummary.TotalRevenue / totalVisitors 
            : 0;

        return {
            averageDailyVisitors,
            averageDailyRevenue: parseFloat(averageDailyRevenue.toFixed(2)),
            peakDay: {
                date: peakDay.Date,
                visitors: peakDay.TotalVisitors,
                revenue: peakDay.TotalRevenue
            },
            slowestDay: {
                date: slowestDay.Date,
                visitors: slowestDay.TotalVisitors,
                revenue: slowestDay.TotalRevenue
            },
            totalVisitors,
            revenuePerVisitor: parseFloat(revenuePerVisitor.toFixed(2))
        };
    }

    /**
     * Format report as plain text for console display
     */
    formatAsText(report) {
        const lines = [];
        
        lines.push('═══════════════════════════════════════════════════');
        lines.push('        ZOO SIMULATION SUMMARY REPORT');
        lines.push('═══════════════════════════════════════════════════');
        lines.push('');
        
        // Session Info
        lines.push('SESSION INFORMATION:');
        lines.push(`  Session ID: ${report.sessionInfo.SessionID}`);
        lines.push(`  Start Date: ${report.sessionInfo.StartDate.toLocaleDateString()}`);
        lines.push(`  End Date: ${report.sessionInfo.EndDate ? report.sessionInfo.EndDate.toLocaleDateString() : 'In Progress'}`);
        lines.push(`  Total Days: ${report.sessionInfo.TotalDays}`);
        lines.push(`  Status: ${report.sessionInfo.Status}`);
        lines.push('');
        
        // Overall Statistics
        lines.push('OVERALL STATISTICS:');
        lines.push(`  Total Revenue: $${report.sessionInfo.TotalRevenue.toLocaleString()}`);
        lines.push(`  Total Visitors: ${report.statistics.totalVisitors.toLocaleString()}`);
        lines.push(`  Revenue per Visitor: $${report.statistics.revenuePerVisitor.toFixed(2)}`);
        lines.push(`  Average Daily Visitors: ${report.statistics.averageDailyVisitors.toLocaleString()}`);
        lines.push(`  Average Daily Revenue: $${report.statistics.averageDailyRevenue.toLocaleString()}`);
        lines.push('');
        
        // Peak Performance
        lines.push('PERFORMANCE HIGHLIGHTS:');
        lines.push(`  Best Day: ${report.statistics.peakDay.date.toLocaleDateString()}`);
        lines.push(`    - Visitors: ${report.statistics.peakDay.visitors.toLocaleString()}`);
        lines.push(`    - Revenue: $${report.statistics.peakDay.revenue.toLocaleString()}`);
        lines.push(`  Slowest Day: ${report.statistics.slowestDay.date.toLocaleDateString()}`);
        lines.push(`    - Visitors: ${report.statistics.slowestDay.visitors.toLocaleString()}`);
        lines.push(`    - Revenue: $${report.statistics.slowestDay.revenue.toLocaleString()}`);
        lines.push('');
        
        // Daily Breakdown
        lines.push('DAILY BREAKDOWN:');
        lines.push('─────────────────────────────────────────────────');
        lines.push('Date       | Visitors | Revenue   | Weather');
        lines.push('─────────────────────────────────────────────────');
        
        report.dailyBreakdowns.forEach(day => {
            const date = day.Date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
            const visitors = day.TotalVisitors.toString().padStart(8);
            const revenue = `$${day.TotalRevenue.toLocaleString()}`.padStart(9);
            const weather = (day.WeatherCondition || 'N/A').padEnd(10);
            
            lines.push(`${date.padEnd(10)} | ${visitors} | ${revenue} | ${weather}`);
        });
        
        lines.push('─────────────────────────────────────────────────');
        lines.push('');
        lines.push(`Report generated: ${new Date(report.generatedAt).toLocaleString()}`);
        lines.push('═══════════════════════════════════════════════════');
        
        return lines.join('\n');
    }

    /**
     * Format report as HTML for web display
     */
    formatAsHTML(report) {
        return `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Zoo Simulation Report - Session ${report.sessionInfo.SessionID}</title>
    <style>
        * {
            margin: 0;
            padding: 0;
            box-sizing: border-box;
        }
        
        body {
            font-family: 'Press Start 2P', monospace;
            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
            min-height: 100vh;
            padding: 20px;
            image-rendering: pixelated;
        }
        
        .container {
            max-width: 900px;
            margin: 0 auto;
            background: #2a2a2a;
            border: 4px solid #000;
            box-shadow: 0 8px 0 #000, 0 8px 20px rgba(0,0,0,0.5);
        }
        
        .header {
            background: linear-gradient(to bottom, #4a4a4a, #2a2a2a);
            border-bottom: 4px solid #000;
            padding: 30px;
            text-align: center;
        }
        
        h1 {
            color: #ffd700;
            font-size: 16px;
            text-shadow: 3px 3px 0 #000;
            margin-bottom: 10px;
        }
        
        .session-id {
            color: #fff;
            font-size: 10px;
            margin-top: 10px;
        }
        
        .content {
            padding: 30px;
            color: #fff;
        }
        
        .section {
            background: #1a1a1a;
            border: 2px solid #444;
            padding: 20px;
            margin-bottom: 20px;
        }
        
        .section-title {
            color: #00ff00;
            font-size: 12px;
            margin-bottom: 15px;
            border-bottom: 2px solid #00ff00;
            padding-bottom: 10px;
        }
        
        .stat-row {
            display: flex;
            justify-content: space-between;
            padding: 8px 0;
            font-size: 9px;
            border-bottom: 1px solid #333;
        }
        
        .stat-label {
            color: #aaa;
        }
        
        .stat-value {
            color: #fff;
            font-weight: bold;
        }
        
        .stat-value.highlight {
            color: #ffd700;
        }
        
        .daily-table {
            width: 100%;
            border-collapse: collapse;
            margin-top: 15px;
            font-size: 8px;
        }
        
        .daily-table th {
            background: #333;
            color: #00ff00;
            padding: 10px 5px;
            text-align: left;
            border: 1px solid #444;
        }
        
        .daily-table td {
            padding: 8px 5px;
            border: 1px solid #333;
            color: #fff;
        }
        
        .daily-table tr:nth-child(even) {
            background: #252525;
        }
        
        .daily-table tr:hover {
            background: #2a4a2a;
        }
        
        .footer {
            text-align: center;
            padding: 20px;
            font-size: 8px;
            color: #888;
            border-top: 2px solid #333;
        }
        
        .print-btn {
            background: #00ff00;
            color: #000;
            border: 3px solid #000;
            padding: 12px 24px;
            font-family: 'Press Start 2P', monospace;
            font-size: 10px;
            cursor: pointer;
            margin-top: 20px;
            box-shadow: 4px 4px 0 #000;
            transition: all 0.1s;
        }
        
        .print-btn:hover {
            background: #00cc00;
            transform: translate(2px, 2px);
            box-shadow: 2px 2px 0 #000;
        }
        
        .print-btn:active {
            transform: translate(4px, 4px);
            box-shadow: 0 0 0 #000;
        }
        
        @media print {
            body {
                background: white;
                padding: 0;
            }
            
            .container {
                box-shadow: none;
                border: none;
            }
            
            .print-btn {
                display: none;
            }
        }
    </style>
</head>
<body>
    <div class="container">
        <div class="header">
            <h1>🦁 ZOO SIMULATION REPORT 🦁</h1>
            <div class="session-id">Session #${report.sessionInfo.SessionID}</div>
        </div>
        
        <div class="content">
            <!-- Session Information -->
            <div class="section">
                <div class="section-title">📊 SESSION INFORMATION</div>
                <div class="stat-row">
                    <span class="stat-label">Start Date:</span>
                    <span class="stat-value">${report.sessionInfo.StartDate.toLocaleDateString()}</span>
                </div>
                <div class="stat-row">
                    <span class="stat-label">End Date:</span>
                    <span class="stat-value">${report.sessionInfo.EndDate ? report.sessionInfo.EndDate.toLocaleDateString() : 'In Progress'}</span>
                </div>
                <div class="stat-row">
                    <span class="stat-label">Total Days Simulated:</span>
                    <span class="stat-value highlight">${report.sessionInfo.TotalDays}</span>
                </div>
                <div class="stat-row">
                    <span class="stat-label">Status:</span>
                    <span class="stat-value">${report.sessionInfo.Status}</span>
                </div>
            </div>
            
            <!-- Overall Statistics -->
            <div class="section">
                <div class="section-title">💰 OVERALL STATISTICS</div>
                <div class="stat-row">
                    <span class="stat-label">Total Revenue:</span>
                    <span class="stat-value highlight">$${report.sessionInfo.TotalRevenue.toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
                </div>
                <div class="stat-row">
                    <span class="stat-label">Total Visitors:</span>
                    <span class="stat-value">${report.statistics.totalVisitors.toLocaleString()}</span>
                </div>
                <div class="stat-row">
                    <span class="stat-label">Revenue per Visitor:</span>
                    <span class="stat-value">$${report.statistics.revenuePerVisitor.toFixed(2)}</span>
                </div>
                <div class="stat-row">
                    <span class="stat-label">Average Daily Visitors:</span>
                    <span class="stat-value">${report.statistics.averageDailyVisitors.toLocaleString()}</span>
                </div>
                <div class="stat-row">
                    <span class="stat-label">Average Daily Revenue:</span>
                    <span class="stat-value">$${report.statistics.averageDailyRevenue.toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
                </div>
            </div>
            
            <!-- Performance Highlights -->
            <div class="section">
                <div class="section-title">🏆 PERFORMANCE HIGHLIGHTS</div>
                <div class="stat-row">
                    <span class="stat-label">Best Day:</span>
                    <span class="stat-value highlight">${report.statistics.peakDay.date.toLocaleDateString()}</span>
                </div>
                <div class="stat-row">
                    <span class="stat-label">└─ Visitors:</span>
                    <span class="stat-value">${report.statistics.peakDay.visitors.toLocaleString()}</span>
                </div>
                <div class="stat-row">
                    <span class="stat-label">└─ Revenue:</span>
                    <span class="stat-value">$${report.statistics.peakDay.revenue.toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
                </div>
                <div class="stat-row">
                    <span class="stat-label">Slowest Day:</span>
                    <span class="stat-value">${report.statistics.slowestDay.date.toLocaleDateString()}</span>
                </div>
                <div class="stat-row">
                    <span class="stat-label">└─ Visitors:</span>
                    <span class="stat-value">${report.statistics.slowestDay.visitors.toLocaleString()}</span>
                </div>
                <div class="stat-row">
                    <span class="stat-label">└─ Revenue:</span>
                    <span class="stat-value">$${report.statistics.slowestDay.revenue.toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
                </div>
            </div>
            
            <!-- Daily Breakdown -->
            <div class="section">
                <div class="section-title">📅 DAILY BREAKDOWN</div>
                <table class="daily-table">
                    <thead>
                        <tr>
                            <th>Date</th>
                            <th>Visitors</th>
                            <th>Adults</th>
                            <th>Children</th>
                            <th>Seniors</th>
                            <th>Members</th>
                            <th>Revenue</th>
                            <th>Weather</th>
                            <th>Temp (°F)</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${report.dailyBreakdowns.map(day => `
                            <tr>
                                <td>${day.Date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</td>
                                <td>${day.TotalVisitors.toLocaleString()}</td>
                                <td>${day.AdultCount.toLocaleString()}</td>
                                <td>${day.ChildCount.toLocaleString()}</td>
                                <td>${day.SeniorCount.toLocaleString()}</td>
                                <td>${day.MemberCount.toLocaleString()}</td>
                                <td>$${day.TotalRevenue.toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2})}</td>
                                <td>${day.WeatherCondition || 'N/A'}</td>
                                <td>${day.Temperature ? day.Temperature.toFixed(1) : 'N/A'}</td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            </div>
            
            <div style="text-align: center;">
                <button class="print-btn" onclick="window.print()">🖨️ PRINT REPORT</button>
            </div>
        </div>
        
        <div class="footer">
            Report generated: ${new Date(report.generatedAt).toLocaleString()}<br>
            Zoo Simulation System v2.0
        </div>
    </div>
</body>
</html>
        `.trim();
    }
}

module.exports = SimulationSummaryReport;
