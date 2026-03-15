// Connect to Socket.IO server
const socket = io({
	timeout: 20000,
	reconnection: true,
	reconnectionDelay: 1000,
	reconnectionAttempts: 5
});

socket.on('connect_error' , (error) => {
	console.error('Connection failed:' , error);
	alert('Cannot connect to server: ' + error.message);
});

socket.on('connect_timeout' , () => {
	console.error('Connection failed:' , error);
	alert('Connection timed out after 20 seconds');
});

// DOM Elements
const connectionStatus = document.getElementById('connectionStatus');
const currentTime = document.getElementById('currentTime');
const simulationStatus = document.getElementById('simulationStatus');
const elapsedHours = document.getElementById('elapsedHours');
const visitorsInZoo = document.getElementById('visitorsInZoo');
const totalToday = document.getElementById('totalToday');
const zooStatus = document.getElementById('zooStatus');
const visitorEventsFeed = document.getElementById('visitorEventsFeed');
const animalEventsFeed = document.getElementById('animalEventsFeed');

// Control buttons
const playBtn = document.getElementById('playBtn');
const pauseBtn = document.getElementById('pauseBtn');
const stepBtn = document.getElementById('stepBtn');
const resetBtn = document.getElementById('resetBtn');
const speedSlider = document.getElementById('speedSlider');
const speedLabel = document.getElementById('speedLabel');

// Report data
let currentReport = null;

// Connection status handlers
socket.on('connect', () => {
    console.log('Connected to server');
    connectionStatus.textContent = 'Connected';
    connectionStatus.className = 'status-badge connected';
});

socket.on('disconnect', () => {
    console.log('Disconnected from server');
    connectionStatus.textContent = 'Disconnected';
    connectionStatus.className = 'status-badge disconnected';
});

// Receive session report when simulation is reset
socket.on('sessionReport', (report) => {
    console.log('Session report received:', report);
    showReportModal(report);
});

// Receive status updates from server
socket.on('status', (data) => {
    console.log('Status update:', data);
    
    // Update time display
    currentTime.textContent = data.currentTime || 'Loading...';
    elapsedHours.textContent = data.elapsedHours || '0.00';
    
    // Update simulation status
    const isRunning = data.isRunning;
    simulationStatus.textContent = isRunning ? 'RUNNING' : 'PAUSED';
    simulationStatus.className = isRunning ? 'status-text running' : 'status-text paused';
    
    // Update button states
    playBtn.disabled = isRunning;
    pauseBtn.disabled = !isRunning;
    
    // Update visitor stats
    visitorsInZoo.textContent = data.visitorsInZoo || 0;
    totalToday.textContent = data.totalToday || 0;
    
    // Update zoo status (open/closed)
    const hour = new Date().getHours(); // This should ideally come from server
    zooStatus.textContent = (data.isRunning && hour >= 9 && hour < 18) ? 'Open' : 'Closed';
    
    // Update events feed
    if (data.events && data.events.length > 0) {
        updateEventsFeed(data.events);
    }
});

// Receive individual events from server
socket.on('event', (event) => {
    console.log('New event:', event);
    
    // Determine which feed to add to based on event content
    if (isVisitorEvent(event)) {
        addEventToFeed(event, visitorEventsFeed);
    } else {
        addEventToFeed(event, animalEventsFeed);
    }
});

// Control button handlers
playBtn.addEventListener('click', () => {
    console.log('Play button clicked');
    socket.emit('start');
});

pauseBtn.addEventListener('click', () => {
    console.log('Pause button clicked');
    socket.emit('pause');
});

stepBtn.addEventListener('click', () => {
    console.log('Step button clicked');
    socket.emit('step', 60); // Step forward 60 minutes
});

resetBtn.addEventListener('click', () => {
    if (confirm('Are you sure you want to reset the simulation?')) {
        console.log('Reset button clicked');
        socket.emit('reset');
        // Clear both event feeds
        visitorEventsFeed.innerHTML = '<p class="no-events">Simulation reset. Press Play to start.</p>';
        animalEventsFeed.innerHTML = '<p class="no-events">Simulation reset. Press Play to start.</p>';
    }
});

// Speed control handler
speedSlider.addEventListener('input', (e) => {
    const speed = parseInt(e.target.value);
    socket.emit('setSpeed', speed);
    updateSpeedLabel(speed);
});

function updateSpeedLabel(speed) {
    let label;
    if (speed === 500) {
        label = '1 sec = 2 min';
    } else if (speed === 1000) {
        label = '1 sec = 1 min';
    } else if (speed === 2000) {
        label = '2 sec = 1 min';
    } else if (speed === 5000) {
        label = '5 sec = 1 min';
    } else {
        label = `${speed}ms interval`;
    }
    speedLabel.textContent = label;
}

// Determine if an event is visitor-related or animal-related
function isVisitorEvent(event) {
    const visitorKeywords = ['visitor', 'arrived', 'left the zoo', 'entrance', 'exit', 'ticket'];
    const lowerEvent = event.toLowerCase();
    return visitorKeywords.some(keyword => lowerEvent.includes(keyword));
}

// Update events feed with array of events
function updateEventsFeed(events) {
    if (events.length === 0) {
        eventsFeed.innerHTML = '<p class="no-events">No events yet. Press Play to start the simulation.</p>';
        return;
    }
    
    eventsFeed.innerHTML = events.map(event => 
        `<div class="event-item">${event}</div>`
    ).join('');
}

// Add a single event to the specified feed
function addEventToFeed(event, targetFeed) {
    // Remove "no events" message if present
    const noEventsMsg = targetFeed.querySelector('.no-events');
    if (noEventsMsg) {
        noEventsMsg.remove();
    }
    
    // Create new event element
    const eventDiv = document.createElement('div');
    eventDiv.className = 'event-item';
    eventDiv.textContent = event;
    
    // Add to top of feed
    targetFeed.insertBefore(eventDiv, targetFeed.firstChild);
    
    // Limit to 20 events per feed
    const eventItems = targetFeed.querySelectorAll('.event-item');
    if (eventItems.length > 20) {
        eventItems[eventItems.length - 1].remove();
    }
}

// Keyboard shortcuts
document.addEventListener('keydown', (e) => {
    // Don't trigger if user is typing in an input
    if (e.target.tagName === 'INPUT') return;
    
    switch(e.key.toLowerCase()) {
        case 'p':
            if (!playBtn.disabled) {
                playBtn.click();
            } else if (!pauseBtn.disabled) {
                pauseBtn.click();
            }
            break;
        case 's':
            stepBtn.click();
            break;
        case 'r':
            resetBtn.click();
            break;
    }
});

// Initial setup
console.log('Zoo Simulation Dashboard loaded');
updateSpeedLabel(1000);

/**
 * Show report modal with session summary
 */
function showReportModal(report) {
    // Save report for printing
    currentReport = report;
    
    // Create modal if it doesn't exist
    let modal = document.getElementById('reportModal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'reportModal';
        modal.className = 'modal';
        document.body.appendChild(modal);
    }
    
    // Format the report as HTML
    const html = formatReportHTML(report);
    modal.innerHTML = html;
    modal.style.display = 'flex';
}
/**
 * Close report modal
 */
function closeReportModal() {
    const modal = document.getElementById('reportModal');
    if (modal) {
        modal.style.display = 'none';
    }
}
function printReport() {
    if (!currentReport) {
        alert('No report data available');
        return;
    }
    
    const modalBody = document.querySelector('#reportModal .modal-body');
    if (!modalBody) {
        alert('Could not find report content');
        return;
    }
    
    const reportContent = modalBody.innerHTML;
    const printWindow = window.open('', '_blank');
    
    printWindow.document.write(`
        <!DOCTYPE html>
        <html>
        <head>
            <title>Zoo Simulation Report - Session ${currentReport.sessionInfo.SessionID}</title>
            <style>
                body {
                    font-family: 'Courier New', monospace;
                    padding: 20px;
                    max-width: 900px;
                    margin: 0 auto;
                    background: white;
                    color: #333;
                }
                h2, h3, h4 { 
                    color: #2d5016; 
                    margin-top: 20px;
                }
                .stat-grid {
                    display: grid;
                    grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
                    gap: 15px;
                    margin: 15px 0;
                }
                .stat-item {
                    padding: 10px;
                    border: 2px solid #2d5016;
                    background: #f9f9f9;
                }
                .stat-label { 
                    font-weight: bold;
                    display: block;
                }
                .stat-value { 
                    display: block; 
                    margin-top: 5px; 
                    font-size: 1.2em; 
                }
                .highlight { 
                    color: #2d5016; 
                    font-weight: bold; 
                }
                .table-container {
                    overflow-x: auto;
                    margin: 15px 0;
                }
                table {
                    width: 100%;
                    border-collapse: collapse;
                    margin: 15px 0;
                }
                th, td {
                    border: 1px solid #2d5016;
                    padding: 8px;
                    text-align: left;
                }
                th {
                    background: #2d5016;
                    color: white;
                }
                .highlight-grid {
                    display: grid;
                    grid-template-columns: 1fr 1fr;
                    gap: 20px;
                    margin: 15px 0;
                }
                .highlight-card {
                    padding: 15px;
                    border: 3px solid #2d5016;
                    text-align: center;
                }
                .highlight-card h4 {
                    margin-top: 0;
                }
                .report-section {
                    margin: 30px 0;
                    page-break-inside: avoid;
                }
                @media print {
                    body { padding: 0; }
                }
            </style>
        </head>
        <body>
            <h2>🦁 ZOO SIMULATION REPORT 🦁</h2>
            ${reportContent}
        </body>
        </html>
    `);
    
    printWindow.document.close();
    
    // Auto-trigger print dialog
    setTimeout(() => {
        printWindow.print();
    }, 1000);
}
             
/**
 * Format report data as HTML
 */
function formatReportHTML(report) {
    const session = report.sessionInfo;
    const stats = report.statistics;
    const dailyBreakdowns = report.dailyBreakdowns;
    
    return `
        <div class="modal-content">
            <div class="modal-header">
                <h2>🦁 SIMULATION COMPLETE 🦁</h2>
                <button class="modal-close" onclick="closeReportModal()">✕</button>
            </div>
            
            <div class="modal-body">
                <!-- Session Summary -->
                <div class="report-section">
                    <h3>Session Summary</h3>
                    <div class="stat-grid">
                        <div class="stat-item">
                            <span class="stat-label">Session ID:</span>
                            <span class="stat-value">#${session.SessionID}</span>
                        </div>
                        <div class="stat-item">
                            <span class="stat-label">Start Date:</span>
                            <span class="stat-value">${new Date(session.StartDate).toLocaleDateString()}</span>
                        </div>
                        <div class="stat-item">
                            <span class="stat-label">End Date:</span>
                            <span class="stat-value">${new Date(session.EndDate).toLocaleDateString()}</span>
                        </div>
                        <div class="stat-item">
                            <span class="stat-label">Total Days:</span>
                            <span class="stat-value highlight">${session.TotalDays}</span>
                        </div>
                    </div>
                </div>
                
                <!-- Performance Stats -->
                <div class="report-section">
                    <h3>Performance Stats</h3>
                    <div class="stat-grid">
                        <div class="stat-item">
                            <span class="stat-label">Total Revenue:</span>
                            <span class="stat-value highlight">$${session.TotalRevenue.toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
                        </div>
                        <div class="stat-item">
                            <span class="stat-label">Total Visitors:</span>
                            <span class="stat-value">${stats.totalVisitors.toLocaleString()}</span>
                        </div>
                        <div class="stat-item">
                            <span class="stat-label">Avg Daily Visitors:</span>
                            <span class="stat-value">${stats.averageDailyVisitors.toLocaleString()}</span>
                        </div>
                        <div class="stat-item">
                            <span class="stat-label">Revenue per Visitor:</span>
                            <span class="stat-value">$${stats.revenuePerVisitor.toFixed(2)}</span>
                        </div>
                    </div>
                </div>
                
                <!-- Best & Worst Days -->
                <div class="report-section">
                    <h3>Highlights</h3>
                    <div class="highlight-grid">
                        <div class="highlight-card best">
                            <h4>🏆 Best Day</h4>
                            <p class="highlight-date">${new Date(stats.peakDay.date).toLocaleDateString()}</p>
                            <p>${stats.peakDay.visitors.toLocaleString()} visitors</p>
                            <p class="highlight-revenue">$${stats.peakDay.revenue.toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2})}</p>
                        </div>
                        <div class="highlight-card worst">
                            <h4>📉 Slowest Day</h4>
                            <p class="highlight-date">${new Date(stats.slowestDay.date).toLocaleDateString()}</p>
                            <p>${stats.slowestDay.visitors.toLocaleString()} visitors</p>
                            <p class="highlight-revenue">$${stats.slowestDay.revenue.toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2})}</p>
                        </div>
                    </div>
                </div>
                <!-- Exhibit Analytics -->
                <div class="report-section">
                    <h3>🏛️ Exhibit Analytics</h3>
                    <div class="stat-grid">
                        <div class="stat-item">
                            <span class="stat-label">Most Visited:</span>
                            <span class="stat-value highlight">${report.exhibitAnalytics.mostVisited ? report.exhibitAnalytics.mostVisited.ExhibitName + ' (' + report.exhibitAnalytics.mostVisited.TotalVisits + ' visits)' : 'N/A'}</span>
                        </div>
                        <div class="stat-item">
                            <span class="stat-label">Least Visited:</span>
                            <span class="stat-value">${report.exhibitAnalytics.leastVisited ? report.exhibitAnalytics.leastVisited.ExhibitName + ' (' + report.exhibitAnalytics.leastVisited.TotalVisits + ' visits)' : 'N/A'}</span>
                        </div>
                        <div class="stat-item">
                            <span class="stat-label">Total Exhibits Tracked:</span>
                            <span class="stat-value">${report.exhibitAnalytics.totalExhibitsTracked}</span>
                        </div>
                    </div>
                </div>

                <!-- Animal Care Stats -->
                <div class="report-section">
                    <h3>🩺 Animal Care</h3>
                    <div class="stat-grid">
                        <div class="stat-item">
                            <span class="stat-label">Total Feedings:</span>
                            <span class="stat-value highlight">${report.animalCare.totalFeedings.toLocaleString()}</span>
                        </div>
                        <div class="stat-item">
                            <span class="stat-label">Vet Visits:</span>
                            <span class="stat-value">${report.animalCare.totalVetVisits.toLocaleString()}</span>
                        </div>
                    </div>
                    ${report.animalCare.topFedAnimals.length > 0 ? `
                        <h4>Top Fed Animals</h4>
                        <div class="table-container">
                            <table class="daily-table">
                                <thead>
                                    <tr>
                                        <th>Animal</th>
                                        <th>Species</th>
                                        <th>Feedings</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    ${report.animalCare.topFedAnimals.slice(0, 5).map(animal => `
                                        <tr>
                                            <td>${animal.AnimalName}</td>
                                            <td>${animal.Species}</td>
                                            <td>${animal.FeedingCount}</td>
                                        </tr>
                                    `).join('')}
                                </tbody>
                            </table>
                        </div>
                    ` : ''}
                    ${report.animalCare.animalsWithVetCare.length > 0 ? `
                        <h4>Animals with Vet Care</h4>
                        <div class="table-container">
                            <table class="daily-table">
                                <thead>
                                    <tr>
                                        <th>Animal</th>
                                        <th>Species</th>
                                        <th>Visits</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    ${report.animalCare.animalsWithVetCare.slice(0, 5).map(animal => `
                                        <tr>
                                            <td>${animal.AnimalName}</td>
                                            <td>${animal.Species}</td>
                                            <td>${animal.VisitCount}</td>
                                        </tr>
                                    `).join('')}
                                </tbody>
                            </table>
                        </div>
                    ` : ''}
                </div>

                <!-- Visitor Analytics -->
                <div class="report-section">
                    <h3>👥 Visitor Analytics</h3>
                    ${report.timeAnalytics.busiestTimes.length > 0 ? `
                        <h4>Busiest Times</h4>
                        <div class="stat-grid">
                            ${report.timeAnalytics.busiestTimes.slice(0, 3).map(time => `
                                <div class="stat-item">
                                    <span class="stat-label">${time.Hour}:</span>
                                    <span class="stat-value">${time.VisitorCount} visitors</span>
                                </div>
                            `).join('')}
                        </div>
                    ` : ''}
                    ${report.ticketAnalytics.byType.length > 0 ? `
                        <h4>Ticket Types</h4>
                        <div class="table-container">
                            <table class="daily-table">
                                <thead>
                                    <tr>
                                        <th>Type</th>
                                        <th>Count</th>
                                        <th>Revenue</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    ${report.ticketAnalytics.byType.map(ticket => `
                                        <tr>
                                            <td>${ticket.VisitorType}</td>
                                            <td>${ticket.Count.toLocaleString()}</td>
                                            <td>$${ticket.Revenue.toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2})}</td>
                                        </tr>
                                    `).join('')}
                                </tbody>
                            </table>
                        </div>
                    ` : ''}
                </div>

                <!-- Sales Analytics -->
                ${report.salesAnalytics.byLocation.length > 0 ? `
                    <div class="report-section">
                        <h3>💰 Sales by Location</h3>
                        <div class="table-container">
                            <table class="daily-table">
                                <thead>
                                    <tr>
                                        <th>Location</th>
                                        <th>Type</th>
                                        <th>Sales</th>
                                        <th>Revenue</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    ${report.salesAnalytics.byLocation.slice(0, 10).map(location => `
                                        <tr>
                                            <td>${location.LocationName}</td>
                                            <td>${location.LocationType}</td>
                                            <td>${location.TotalSales.toLocaleString()}</td>
                                            <td>$${location.TotalRevenue.toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2})}</td>
                                        </tr>
                                    `).join('')}
                                </tbody>
                            </table>
                        </div>
                    </div>
                ` : ''}
                <!-- Daily Breakdown -->
                <div class="report-section">
                    <h3>Daily Breakdown</h3>
                    <div class="table-container">
                        <table class="daily-table">
                            <thead>
                                <tr>
                                    <th>Date</th>
                                    <th>Visitors</th>
                                    <th>Revenue</th>
                                    <th>Weather</th>
                                    <th>Temp (°F)</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${dailyBreakdowns.map(day => `
                                    <tr>
                                        <td>${new Date(day.Date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</td>
                                        <td>${day.TotalVisitors.toLocaleString()}</td>
                                        <td>$${day.TotalRevenue.toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2})}</td>
                                        <td>${day.WeatherCondition || 'N/A'}</td>
                                        <td>${day.Temperature ? day.Temperature.toFixed(1) : 'N/A'}</td>
                                    </tr>
                                `).join('')}
                            </tbody>
                        </table>
                    </div>
                </div>
            </div>
            
            <div class="modal-footer">
                <button class="btn btn-secondary" onclick="printReport()"> SAVE REPORT</button>
                <button class="btn btn-primary" onclick="closeReportModal()">START NEW SIMULATION</button>
            </div>
        </div>
    `;
}
