// server.js - Main server and simulation entry point
const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const path = require('path');
require('dotenv').config();

const { getConnection, closeConnection, sql } = require('./database/dbConnection');
const { clearTodayData } = require('./database/dbClearToday');
const SessionManager = require('./database/sessionManager');
const TimeController = require('./simulation/timeController');
const VisitorSimulator = require('./simulation/visitorSimulator');
const AnimalSimulator = require('./simulation/animalSimulator');
const SalesSimulator = require('./simulation/salesSimulator');

// Create Express app and HTTP server
const app = express();
const server = http.createServer(app);
const io = socketIo(server, {
	pingTimeout: 60000,
	pingInterval: 25000,
	connectTimeout: 45000,
	transports: ['polling'],
	cors: {
		origin: "*",
		methods: ["GET", "post"]
	}
});

// Serve static files from public directory
app.use(express.static(path.join(__dirname, '../public')));

// Store recent events for display
const recentEvents = [];
const MAX_EVENTS = 10;

/**
 * Add event to recent events list
 */
function logEvent(message) {
    const timestamp = new Date().toLocaleString('en-US', {
        weekday: 'short',
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true
    });
    const event = `[${timestamp}] ${message}`;
    
    recentEvents.unshift(event);
    if (recentEvents.length > MAX_EVENTS) {
        recentEvents.pop();
    }
    
    console.log(event);
    
    // Broadcast to web clients
    io.emit('event', event);
}

// Initialize simulation components
const timeController = new TimeController();
const sessionManager = new SessionManager(timeController);
const visitorSimulator = new VisitorSimulator(timeController, logEvent, sessionManager);
const animalSimulator = new AnimalSimulator(timeController, logEvent, sessionManager);
const salesSimulator = new SalesSimulator(timeController, sessionManager);

// Initialize simulators with data
async function initializeSimulators() {
    await visitorSimulator.loadHabitats();
    await animalSimulator.loadAnimals();
    console.log('✓ Simulators initialized');
}

// Call initialization
initializeSimulators().catch(err => {
    console.error('Failed to initialize simulators:', err);
    process.exit(1);
});
/**
 * Display simulation status
 */
async function displayStatus() {
    const status = timeController.getStatus();
    const visitorStats = visitorSimulator.getStats(); // No longer needs await
    const animalStats = animalSimulator.getStats();
    const salesStats = salesSimulator.getStats();
    
    console.log('\n===========================================');
    console.log('Zoo Simulation -', status.isRunning ? 'RUNNING' : 'PAUSED');
    console.log(`Current Time: ${status.currentTime}`);
    console.log(`Speed: ${status.speed}ms | Elapsed: ${status.elapsedHours} hours`);
    console.log('===========================================');
    console.log(`Visitors in Zoo: ${visitorStats.visitorsInZoo}`);
    console.log(`Total Visitors Today: ${visitorStats.totalToday}`);
    console.log(`Active Animals: ${animalStats.totalAnimals}`);
    console.log(`Sales Today: ${salesStats.salesToday} | Revenue: $${salesStats.totalRevenue}`);
    console.log('\nRecent Events:');
    recentEvents.slice(0, 5).forEach(event => console.log(event));
    console.log('===========================================\n');
    
    // Broadcast status to web clients
    io.emit('status', {
        ...status,
        ...visitorStats,
        ...animalStats,
        ...salesStats,
        events: recentEvents
    });
}

/**
 * Run simulation tick
 */
async function runSimulationTick(currentTime) {
    try {
        // Run all simulators
        await visitorSimulator.simulate();
        await animalSimulator.simulate();
        await salesSimulator.simulate();
        
        // Display status every 15 minutes
        if (currentTime.getMinutes() % 15 === 0) {
            displayStatus();
        }
        
        // Check for zoo closing
        if (currentTime.getHours() === 18 && currentTime.getMinutes() === 0) {
            logEvent('Zoo is now closed');
        }
        
        // Check for zoo opening
        if (currentTime.getHours() === 8 && currentTime.getMinutes() === 0) {
            logEvent('Zoo is now open!');
        }
        
    } catch (err) {
        console.error('Error during simulation tick:', err.message);
    }
}

/**
 * Handle simulation tick
 */
timeController.on('tick', runSimulationTick);

/**
 * Handle new day - reset daily counters
 */
timeController.on('newDay', () => {
    console.log('\n New day started - resetting daily counters');
    visitorSimulator.resetDaily();
    salesSimulator.resetDaily();
    animalSimulator.fedAnimalsToday?.clear(); // Reset feeding tracker if it exists
});

/**
 * Handle WebSocket connections
 */
io.on('connection', (socket) => {
    console.log('Web client connected');
    
    // Send current status to new client
    const status = timeController.getStatus();
    const visitorStats = visitorSimulator.getStats(); // No longer needs await
    const animalStats = animalSimulator.getStats();
    const salesStats = salesSimulator.getStats();
    
    socket.emit('status', {
        ...status,
        ...visitorStats,
        ...animalStats,
        ...salesStats,
        events: recentEvents
    });
    
    // Handle control commands from web interface
    socket.on('start', () => {
        timeController.start();
        displayStatus();
    });
    
    socket.on('pause', () => {
        timeController.pause();
        displayStatus();
    });
    
    socket.on('step', async () => {
        // Step forward (now ticks 60 times internally)
        await timeController.stepForward();
        
        // Brief wait for any final async operations
        await new Promise(resolve => setTimeout(resolve, 100));
        
        // Force update display
        await displayStatus();
    });
    
    socket.on('reset', async () => {
        console.log('\n Reset requested - ending current session...');
        
        try {
            // End current session and get the session ID
            const endedSessionId = await sessionManager.endSession();
            
            // Generate summary report for the ended session
            let report = null;
            if (endedSessionId) {
                console.log(` Generating report for Session ${endedSessionId}...`);

                // Use the shared database connection
                const { getConnection } = require('./database/dbConnection');
                const db = getConnection();

                // Query session data
                const sessionStmt = db.prepare(`
                    SELECT
                        SessionID,
                        StartDate,
                        EndDate,
                        TotalDays,
                        TotalRevenue,
                        TotalVisitors
                    FROM SimulationSessions
                    WHERE SessionID = ?
                `);
                const sessionResult = sessionStmt.get(endedSessionId);

                // Query daily breakdowns
                const dailyStmt = db.prepare(`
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
                    WHERE SessionID = ?
                    ORDER BY Date ASC
                `);
                const dailyBreakdowns = dailyStmt.all(endedSessionId);

                if (sessionResult) {
                    const sessionInfo = sessionResult;

                    // Calculate statistics
                    const totalVisitors = dailyBreakdowns.reduce((sum, day) => sum + day.TotalVisitors, 0);
                    const averageDailyVisitors = dailyBreakdowns.length > 0
                        ? Math.round(totalVisitors / dailyBreakdowns.length)
                        : 0;
                    const averageDailyRevenue = dailyBreakdowns.length > 0
                        ? sessionInfo.TotalRevenue / dailyBreakdowns.length
                        : 0;

                    const peakDay = dailyBreakdowns.length > 0
                        ? dailyBreakdowns.reduce((max, day) => day.TotalVisitors > max.TotalVisitors ? day : max)
                        : null;

                    const slowestDay = dailyBreakdowns.length > 0
                        ? dailyBreakdowns.reduce((min, day) => day.TotalVisitors < min.TotalVisitors ? day : min)
                        : null;

                    const revenuePerVisitor = totalVisitors > 0
                        ? sessionInfo.TotalRevenue / totalVisitors
                        : 0;
// EXHIBIT ANALYTICS
                    const exhibitVisitsStmt = db.prepare(`
                        SELECT 
                            h.HabitatName as ExhibitName,
                            COUNT(*) as TotalVisits
                        FROM ExhibitVisits ev
                        JOIN Habitats h ON ev.HabitatID = h.HabitatID
                        WHERE ev.SessionID = ?
                        GROUP BY h.HabitatID, h.HabitatName
                        ORDER BY TotalVisits DESC
                    `);
                    const exhibitVisits = exhibitVisitsStmt.all(endedSessionId);
                    
                    const mostVisited = exhibitVisits.length > 0 ? exhibitVisits[0] : null;
                    const leastVisited = exhibitVisits.length > 0 ? exhibitVisits[exhibitVisits.length - 1] : null;

                    // ANIMAL CARE STATS
                    const feedingsStmt = db.prepare(`
                        SELECT COUNT(*) as TotalFeedings
                        FROM Feedings
                        WHERE SessionID = ?
                    `);
                    const feedingsResult = feedingsStmt.get(endedSessionId);

                    const vetVisitsStmt = db.prepare(`
                        SELECT COUNT(*) as TotalVetVisits
                        FROM VeterinaryVisits
                        WHERE SessionID = ?
                    `);
                    const vetVisitsResult = vetVisitsStmt.get(endedSessionId);

                    const topFedAnimalsStmt = db.prepare(`
                        SELECT 
                            a.Name as AnimalName,
                            a.Species,
                            COUNT(*) as FeedingCount
                        FROM Feedings f
                        JOIN Animals a ON f.AnimalID = a.AnimalID
                        WHERE f.SessionID = ?
                        GROUP BY f.AnimalID, a.Name, a.Species
                        ORDER BY FeedingCount DESC
                        LIMIT 10
                    `);
                    const topFedAnimals = topFedAnimalsStmt.all(endedSessionId);

                    const animalsWithVetCareStmt = db.prepare(`
                        SELECT 
                            a.Name as AnimalName,
                            a.Species,
                            COUNT(*) as VisitCount,
                            GROUP_CONCAT(vv.Reason, '; ') as Reasons
                        FROM VeterinaryVisits vv
                        JOIN Animals a ON vv.AnimalID = a.AnimalID
                        WHERE vv.SessionID = ?
                        GROUP BY vv.AnimalID, a.Name, a.Species
                        ORDER BY VisitCount DESC
                        LIMIT 10
                    `);
                    const animalsWithVetCare = animalsWithVetCareStmt.all(endedSessionId);

                    // BUSIEST TIMES
                    const busiestTimesStmt = db.prepare(`
                        SELECT 
                            strftime('%H:00', Timestamp) as Hour,
                            COUNT(*) as VisitorCount
                        FROM VisitorTraffic
                        WHERE SessionID = ?
                        GROUP BY Hour
                        ORDER BY VisitorCount DESC
                        LIMIT 5
                    `);
                    const busiestTimes = busiestTimesStmt.all(endedSessionId);

                    // POPULAR TICKET TYPES
                    const ticketTypesStmt = db.prepare(`
                        SELECT 
                            VisitorType,
                            COUNT(*) as Count,
                            SUM(TicketPrice) as Revenue
                        FROM Visitors
                        WHERE SessionID = ?
                        GROUP BY VisitorType
                        ORDER BY Count DESC
                    `);
                    const ticketTypes = ticketTypesStmt.all(endedSessionId);

                    // SALES BY LOCATION
                    const salesByLocationStmt = db.prepare(`
                        SELECT 
                            l.LocationName as LocationName,
                            l.LocationType as LocationType,
                            COUNT(*) as TotalSales,
                            SUM(s.Amount) as TotalRevenue
                        FROM Sales s
                        JOIN Locations l ON s.LocationID = l.LocationID
                        WHERE s.SessionID = ?
                        GROUP BY l.LocationName, l.LocationType
                        ORDER BY TotalRevenue DESC
                    `);
                    const salesByLocation = salesByLocationStmt.all(endedSessionId);

                   
                  // Build enhanced report object
                    report = {
                        sessionInfo: sessionInfo,
                        dailyBreakdowns: dailyBreakdowns,
                        statistics: {
                            averageDailyVisitors,
                            averageDailyRevenue: parseFloat(averageDailyRevenue.toFixed(2)),
                            peakDay: peakDay ? {
                                date: peakDay.Date,
                                visitors: peakDay.TotalVisitors,
                                revenue: peakDay.TotalRevenue
                            } : null,
                            slowestDay: slowestDay ? {
                                date: slowestDay.Date,
                                visitors: slowestDay.TotalVisitors,
                                revenue: slowestDay.TotalRevenue
                            } : null,
                            totalVisitors,
                            revenuePerVisitor: parseFloat(revenuePerVisitor.toFixed(2))
                        },
                        exhibitAnalytics: {
                            allExhibits: exhibitVisits,
                            mostVisited: mostVisited,
                            leastVisited: leastVisited,
                            totalExhibitsTracked: exhibitVisits.length
                        },
                        animalCare: {
                            totalFeedings: feedingsResult?.TotalFeedings || 0,
                            totalVetVisits: vetVisitsResult?.TotalVetVisits || 0,
                            topFedAnimals: topFedAnimals,
                            animalsWithVetCare: animalsWithVetCare
                        },
                        timeAnalytics: {
                            busiestTimes: busiestTimes
                        },
                        ticketAnalytics: {
                            byType: ticketTypes,
                            mostPopularType: ticketTypes.length > 0 ? ticketTypes[0] : null
                        },
                        salesAnalytics: {
                            byLocation: salesByLocation,
                            topLocation: salesByLocation.length > 0 ? salesByLocation[0] : null
                        },
                        generatedAt: new Date().toISOString()
                    };

                    console.log(`✓ Report generated successfully`);
                }
            }
            
            // Create new session
            await sessionManager.createSession();
            
            // Reset time controller
            timeController.reset();
            
            // Reset all simulators
            visitorSimulator.resetDaily();
            salesSimulator.resetDaily();
            
            // Clear event log
            recentEvents.length = 0;
            
            // Send report to client if available
            if (report) {
                socket.emit('sessionReport', report);
            }
            
            // Update display
            await displayStatus();
            
            console.log('✓ Reset complete - new session started\n');
        } catch (error) {
            console.error(' Error during reset:', error.message);
            console.error(error.stack);
            socket.emit('error', { message: 'Failed to reset simulation' });
        }
    });
    
    socket.on('setSpeed', (speed) => {
        timeController.setSpeed(speed);
    });
    
    socket.on('disconnect', () => {
        console.log('Web client disconnected');
    });
});

/**
 * Command line interface
 */
const readline = require('readline');
const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
});

console.log('\n Zoo Simulation Starting...\n');
console.log('Commands:');
console.log('  P - Play/Pause');
console.log('  S - Step forward 1 hour');
console.log('  R - Reset simulation');
console.log('  Q - Quit');
console.log('  ? - Show status\n');

rl.on('line', async (input) => {
    const command = input.trim().toUpperCase();
    
    switch (command) {
        case 'P':
            if (timeController.isRunning) {
                timeController.pause();
            } else {
                timeController.start();
            }
            displayStatus();
            break;
            
        case 'S':
            await timeController.stepForward();
            // Brief wait for any final operations
            await new Promise(resolve => setTimeout(resolve, 100));
            await displayStatus();
            break;
            
        case 'R':
            console.log('\n Reset requested - ending current session...');
            await sessionManager.endSession();
            await sessionManager.createSession();
            timeController.reset();
            visitorSimulator.resetDaily();
            salesSimulator.resetDaily();
            recentEvents.length = 0;
            await displayStatus();
            console.log(' Reset complete - new session started\n');
            break;
            
        case '?':
            displayStatus();
            break;
            
        case 'Q':
            console.log('\n Shutting down...');
            cleanup();
            break;
            
        default:
            console.log('Unknown command. Press ? for status');
    }
});

/**
 * Cleanup on exit
 */
async function cleanup() {
    console.log('\n Shutting down...');
    timeController.pause();
    await sessionManager.endSession();
    await closeConnection();
    rl.close();
    server.close();
    process.exit(0);
}

process.on('SIGINT', cleanup);
process.on('SIGTERM', cleanup);

/**
 * Start the server
 */
async function startServer() {
    try {
        // Test database connection
        await getConnection();
        console.log('Database connected successfully\n');
        
        // Create new simulation session
        await sessionManager.createSession();
        
        // Load simulation data
        console.log('Loading simulation data...');
        await animalSimulator.loadAnimals();
        await salesSimulator.loadLocations();
        console.log('');
        
        // Start web server
        const PORT = process.env.PORT || 3000;
        server.listen(PORT, '0.0.0.0', () => {
            console.log(`Web interface running at http://localhost:${PORT}`);
            console.log('Command line controls active\n');
            displayStatus();
        });
        
    } catch (err) {
        console.error('Failed to start server:', err.message);
        process.exit(1);
    }
}

// Start everything
startServer();
