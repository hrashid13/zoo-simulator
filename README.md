# Zoo Simulation System

A full-stack, data-driven zoo operations simulator designed to run on a **Raspberry Pi Zero 2 W** as a portable wireless hotspot. At career fairs and demos, attendees connect their phone or laptop to the Pi's Wi-Fi network and interact with a live simulation running entirely offline — no internet required.

---

## How It Works (The Pi Demo)

The Raspberry Pi broadcasts a Wi-Fi hotspot named **Hesham-Pi**. Once connected, any device on the network can open a browser and access the full simulation dashboard at a local hostname — no cables, no internet, no setup required on the visitor's end.

The simulation runs continuously on the Pi via a `systemd` service that starts automatically on boot. The Pi is powered by a portable battery bank, making it completely self-contained and portable for career fair tables.

Connect. Browse. Watch the zoo come alive.

---

## Project Overview

This project simulates the day-to-day operations of a zoo — visitor flow, animal health, habitat management, staff assignments, food sales, and ticket revenue — all backed by a normalized relational database with real-time updates streamed to a web dashboard.

It was built as a portfolio project to demonstrate skills in:
- **Database design** — 17 normalized tables, proper foreign key relationships, SessionID-based data isolation
- **Back-end development** — Node.js + Express REST API with Socket.IO for real-time updates
- **Simulation architecture** — modular simulator components with accelerated time (1 real second = 1 simulated minute)
- **Embedded systems deployment** — production systemd service on Raspberry Pi with offline-capable frontend

---

## Features

- 400+ animals across 25 habitats, each with tracked health, hunger, and happiness scores
- Accelerated time simulation — a full zoo day runs in real-world minutes
- SessionID architecture — multiple independent simulation runs with zero data bleed-through
- Real-time dashboard — live stats pushed via Socket.IO without page refreshes
- Visitor and sales simulation — dynamic ticket pricing (71 pricing tiers), foot traffic patterns, and concession sales
- Summary reports — end-of-session analytics exportable for BI tools like Power BI
- Zoo map view — visual layout of habitats and locations
- Offline-first — local web-safe fonts and no external CDN dependencies for Pi deployment

---

## Tech Stack

| Layer | Technology |
|---|---|
| Runtime | Node.js |
| Web Framework | Express |
| Database | SQLite (via better-sqlite3) |
| Real-Time | Socket.IO |
| Frontend | Vanilla HTML / CSS / JS |
| Hardware | Raspberry Pi Zero 2 W |
| Hotspot | RaspAP |
| Process Manager | systemd |

---

## Project Structure

```
zoo-simulator/
├── public/                   # Frontend (served to connected devices)
│   ├── index.html            # Main dashboard
│   ├── zoo-map.html          # Habitat map view
│   ├── script.js
│   └── style.css
├── server/
│   ├── server.js             # Express + Socket.IO entry point
│   ├── database/
│   │   ├── dbConnection.js   # SQLite connection pool
│   │   ├── dbClearToday.js   # Session cleanup utility
│   │   └── sessionManager.js # SessionID lifecycle management
│   └── simulation/
│       ├── timeController.js       # Accelerated clock engine
│       ├── animalSimulator.js      # Animal health & feeding logic
│       ├── visitorSimulator.js     # Visitor arrival & behavior
│       ├── salesSimulator.js       # Ticket & concession revenue
│       ├── simulation-report-api.js
│       └── simulation-summary-report.js
├── create_sqlite_db.py       # DB bootstrap script (seed data)
├── ZooSimulationDB_Schema.sql
├── Animals.csv
├── Habitats.csv
├── Locations.csv
├── Staff.csv
├── TicketPricing.csv
└── package.json
```

---

## Getting Started (Local)

Prerequisites: Node.js 18+, Python 3 (for DB setup)

```bash
# Clone the repo
git clone https://github.com/YOUR_USERNAME/zoo-simulator.git
cd zoo-simulator

# Install dependencies
npm install

# Create and seed the database
python create_sqlite_db.py

# Start the server
npm start
```

Then open `http://localhost:3000` in your browser.

---

## Raspberry Pi Deployment

The Pi is configured with RaspAP to broadcast a local Wi-Fi hotspot. The simulation server runs as a `systemd` service for automatic startup on boot.

Key Pi-specific optimizations:
- Batch SQLite transactions to handle 400+ animal updates efficiently on limited hardware
- Local web-safe fonts with no external CDN dependency
- Selective feature disabling to stay within the Pi Zero 2 W's memory constraints

---

## Database Design

The SQLite database contains 17 normalized tables covering:

`Animals` · `Habitats` · `AnimalHealth` · `FeedingRecords` · `Staff` · `StaffAssignments` · `Visitors` · `Transactions` · `TicketPricing` · `Locations` · `SimulationSessions` · and more.

A SessionID is assigned to every simulation run, allowing clean analytics across multiple runs without accumulating stale data.

---

## License

This project is for educational and portfolio purposes. Player statistics are sourced from publicly available data on Elite Prospects.

**Hesham**
- Portfolio: https://www.heshamrashid.org/
- LinkedIn: https://www.linkedin.com/in/hesham-rashid/ 
- Email: h.f.rashid@gmail.com

Master's in AI and Business Analytics - University of South Florida

---

## Contact

For questions or collaboration opportunities, please reach out via h.f.rashid@gmail.com
