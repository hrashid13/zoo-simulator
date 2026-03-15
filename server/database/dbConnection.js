// dbConnection.js - Handles connection to SQLite database
const Database = require('better-sqlite3');
const path = require('path');

// Database file path
const dbPath = path.join(__dirname, '../../zoo.db');

// Single database connection instance
let db = null;

/**
 * Get database connection
 * SQLite doesn't use connection pools like SQL Server - single connection is fine
 */
function getConnection() {
    try {
        if (!db) {
            db = new Database(dbPath, { 
                verbose: console.log,
                fileMustExist: true 
            });
            console.log('Connected to SQLite database');
            
            // Enable foreign keys
            db.pragma('foreign_keys = ON');
        }
        
        return db;
    } catch (err) {
        console.error('Database connection error:', err.message);
        throw err;
    }
}

/**
 * Close database connection
 */
function closeConnection() {
    try {
        if (db) {
            db.close();
            db = null;
            console.log('Database connection closed');
        }
    } catch (err) {
        console.error('Error closing database connection:', err.message);
    }
}

/**
 * Execute a SQL query (SELECT statements)
 * Returns array of rows
 */
function executeQuery(query, params = []) {
    try {
        const connection = getConnection();
        
        // Convert named parameters (@param) to positional (?)
        // This is for SQL Server compatibility
        let convertedQuery = query;
        const paramArray = [];
        
        if (typeof params === 'object' && !Array.isArray(params)) {
            // Named parameters (@param syntax)
            Object.keys(params).forEach(key => {
                convertedQuery = convertedQuery.replace(new RegExp(`@${key}\\b`, 'g'), '?');
                paramArray.push(params[key]);
            });
        } else {
            // Already positional parameters
            paramArray.push(...params);
        }
        
        const stmt = connection.prepare(convertedQuery);
        const rows = stmt.all(...paramArray);
        
        // Return in SQL Server format for compatibility
        return {
            recordset: rows,
            rowsAffected: [rows.length]
        };
    } catch (err) {
        console.error('Query execution error:', err.message);
        console.error('Query:', query);
        console.error('Params:', params);
        throw err;
    }
}

/**
 * Execute an INSERT/UPDATE/DELETE query
 * Returns info about rows affected
 */
function executeNonQuery(query, params = []) {
    try {
        const connection = getConnection();
        
        // Convert named parameters (@param) to positional (?)
        let convertedQuery = query;
        const paramArray = [];
        
        if (typeof params === 'object' && !Array.isArray(params)) {
            Object.keys(params).forEach(key => {
                convertedQuery = convertedQuery.replace(new RegExp(`@${key}\\b`, 'g'), '?');
                paramArray.push(params[key]);
            });
        } else {
            paramArray.push(...params);
        }
        
        const stmt = connection.prepare(convertedQuery);
        const info = stmt.run(...paramArray);
        
        // Return in SQL Server format for compatibility
        return {
            rowsAffected: [info.changes],
            lastID: info.lastInsertRowid
        };
    } catch (err) {
        console.error('Query execution error:', err.message);
        console.error('Query:', query);
        console.error('Params:', params);
        throw err;
    }
}

/**
 * Create a mock 'sql' object for compatibility with existing code
 * that uses template literals like: sql.query`SELECT * FROM table`
 */
const sql = {
    query: function(strings, ...values) {
        // Build the query from template literal
        let query = '';
        strings.forEach((str, i) => {
            query += str;
            if (i < values.length) {
                query += '?';
            }
        });
        
        return executeQuery(query, values);
    }
};

module.exports = {
    getConnection,
    closeConnection,
    executeQuery,
    executeNonQuery,
    sql
};
