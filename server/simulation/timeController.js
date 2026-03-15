/**
 * TimeController
 * Manages simulation time and controls
 */
const EventEmitter = require('events');

class TimeController extends EventEmitter {
    constructor() {
        super();
        
        // Simulation state - Start at today's date at 8 AM
        const today = new Date();
        today.setHours(8, 0, 0, 0); // Set to 8:00:00 AM today
        
        this.isRunning = false;
        this.currentTime = today;
        this.speed = 1000; // 1 real second = 1 simulated minute (1000ms interval)
        this.intervalId = null;
        this.autoStopHours = 8; // Auto-pause after 8 simulated hours
        this.startTime = new Date(this.currentTime);
        
        // Zoo hours
        this.ZOO_OPEN_HOUR = 8;   // 8 AM
        this.ZOO_CLOSE_HOUR = 18; // 6 PM
    }

    /**
     * Start the simulation
     */
    start() {
        if (this.isRunning) {
            console.log('Simulation is already running');
            return;
        }

        // Check if after closing time
        const hour = this.currentTime.getHours();
        if (hour >= this.ZOO_CLOSE_HOUR || hour < this.ZOO_OPEN_HOUR) {
            console.log('\n⚠️  Zoo is currently closed');
            console.log(`Current time: ${this.formatTime(this.currentTime)}`);
            console.log('Advancing to next opening at 8:00 AM...\n');
            
            // Advance to next 8 AM
            this.advanceToNextOpen();
        }

        this.isRunning = true;
        console.log('Simulation STARTED');
        console.log(`Current Time: ${this.formatTime(this.currentTime)}`);
        
        this.intervalId = setInterval(() => {
            this.tick();
        }, this.speed);

        this.emit('started');
    }

    /**
     * Pause the simulation
     */
    pause() {
        if (!this.isRunning) {
            console.log('Simulation is already paused');
            return;
        }

        this.isRunning = false;
        
        if (this.intervalId) {
            clearInterval(this.intervalId);
            this.intervalId = null;
        }

        console.log('Simulation PAUSED');
        console.log(`Current Time: ${this.formatTime(this.currentTime)}`);
        
        this.emit('paused');
    }

    /**
     * Advance time by one minute
     */
    tick() {
        // Advance by 1 minute
        this.currentTime = new Date(this.currentTime.getTime() + 60000);
        
        // Check if we've hit closing time (6 PM)
        const hour = this.currentTime.getHours();
        const minute = this.currentTime.getMinutes();
        
        if (hour === this.ZOO_CLOSE_HOUR && minute === 0) {
            console.log('\n🔔 Zoo closing time reached (6:00 PM)');
            this.pause();
        }
        
        // Emit tick event with current time for other systems to react
        this.emit('tick', this.getCurrentTime());
    }

    /**
     * Step forward 1 hour by ticking 60 times (or until closing time)
     */
    async step() {
        const currentHour = this.currentTime.getHours();
        const currentMinute = this.currentTime.getMinutes();
        
        // If after closing or before opening, advance to next 8 AM
        if (currentHour >= this.ZOO_CLOSE_HOUR || currentHour < this.ZOO_OPEN_HOUR) {
            console.log('\n⚠️  Zoo is closed. Advancing to next opening at 8:00 AM');
            this.advanceToNextOpen();
            this.emit('tick', this.getCurrentTime());
            return;
        }
        
        // Calculate how many minutes until 6 PM
        const minutesUntilClosing = (this.ZOO_CLOSE_HOUR - currentHour) * 60 - currentMinute;
        
        // Step either 60 minutes or until closing, whichever is less
        const minutesToStep = Math.min(60, minutesUntilClosing);
        
        console.log(`\nStepping forward ${minutesToStep} minute${minutesToStep > 1 ? 's' : ''}...`);
        
        // Tick once per minute
        for (let i = 0; i < minutesToStep; i++) {
            this.tick();
            // Small delay to let each tick process
            await new Promise(resolve => setTimeout(resolve, 10));
        }
        
        console.log(`Stepped to: ${this.formatTime(this.currentTime)}`);
        
        // Check if we've reached closing time
        if (this.currentTime.getHours() === this.ZOO_CLOSE_HOUR && this.currentTime.getMinutes() === 0) {
            console.log('🔔 Zoo is now closed. Next step will advance to 8:00 AM next day.');
        }
    }

    /**
     * Alias for step() - for compatibility
     */
    async stepForward(minutes = 60) {
        // Only support 60 minute steps for now
        await this.step();
    }

    /**
     * Advance to next zoo opening (8 AM)
     */
    advanceToNextOpen() {
        const currentHour = this.currentTime.getHours();
        const isNewDay = currentHour >= this.ZOO_CLOSE_HOUR;
        
        if (currentHour >= this.ZOO_CLOSE_HOUR) {
            // After closing today, go to 8 AM tomorrow
            this.currentTime.setDate(this.currentTime.getDate() + 1);
            this.currentTime.setHours(this.ZOO_OPEN_HOUR, 0, 0, 0);
        } else if (currentHour < this.ZOO_OPEN_HOUR) {
            // Before opening today, go to 8 AM today
            this.currentTime.setHours(this.ZOO_OPEN_HOUR, 0, 0, 0);
        }
        
        console.log(`\n🌅 Advanced to next opening: ${this.formatTime(this.currentTime)}`);
        
        // Emit newDay event so simulators can reset their daily counters
        if (isNewDay) {
            this.emit('newDay', this.getCurrentTime());
        }
    }

    /**
     * Check if zoo is currently open
     */
    isZooOpen() {
        const hour = this.currentTime.getHours();
        return hour >= this.ZOO_OPEN_HOUR && hour < this.ZOO_CLOSE_HOUR;
    }

    /**
     * Reset simulation to starting time (today at 8 AM)
     */
    reset() {
        this.pause();
        const today = new Date();
        today.setHours(this.ZOO_OPEN_HOUR, 0, 0, 0);
        this.currentTime = today;
        this.startTime = new Date(this.currentTime);
        console.log('Simulation RESET');
        console.log(`Current Time: ${this.formatTime(this.currentTime)}`);
        this.emit('reset');
    }

    /**
     * Set simulation speed
     */
    setSpeed(milliseconds) {
        this.speed = milliseconds;
        
        // If running, restart interval with new speed
        if (this.isRunning) {
            clearInterval(this.intervalId);
            this.intervalId = setInterval(() => {
                this.tick();
            }, this.speed);
        }
        
        this.emit('speedChanged', milliseconds);
    }

    /**
     * Get current simulation time
     */
    getCurrentTime() {
        return new Date(this.currentTime);
    }

    /**
     * Set current time (useful for testing or resetting to specific time)
     */
    setCurrentTime(date) {
        this.currentTime = new Date(date);
        this.emit('timeChanged');
    }

    /**
     * Get current hour
     */
    getHour() {
        return this.currentTime.getHours();
    }

    /**
     * Get elapsed time in hours since start
     */
    getElapsedHours() {
        return (this.currentTime - this.startTime) / (1000 * 60 * 60);
    }

    /**
     * Format time for display
     */
    formatTime(date) {
        return date.toLocaleString('en-US', {
            weekday: 'short',
            year: 'numeric',
            month: 'short',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
            hour12: true
        });
    }

    /**
     * Get status string
     */
    getStatus() {
        return {
            isRunning: this.isRunning,
            currentTime: this.formatTime(this.currentTime),
            speed: this.speed,
            elapsedHours: this.getElapsedHours().toFixed(2),
            zooStatus: this.isZooOpen() ? 'Open' : 'Closed'
        };
    }

    /**
     * Get simple status string for display
     */
    getStatusString() {
        return this.isRunning ? 'PLAYING' : 'PAUSED';
    }
}

module.exports = TimeController;
