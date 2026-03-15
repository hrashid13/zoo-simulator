#!/usr/bin/env python3
"""
Script to create SQLite database from SQL Server schema and import CSV data
"""
import sqlite3
import csv
import re
import sys

def convert_sql_server_to_sqlite(sql_content):
    """Convert SQL Server schema to SQLite compatible schema"""
    
    # Remove SQL Server specific commands
    sql_content = re.sub(r'USE \[.*?\]\s*GO', '', sql_content)
    sql_content = re.sub(r'SET ANSI_NULLS.*?GO', '', sql_content)
    sql_content = re.sub(r'SET QUOTED_IDENTIFIER.*?GO', '', sql_content)
    sql_content = re.sub(r'/\*\*\*\*\*\*.*?\*\*\*\*\*\*/', '', sql_content)
    sql_content = re.sub(r'GO', ';', sql_content)
    
    # Remove [dbo]. prefix and all square brackets
    sql_content = re.sub(r'\[dbo\]\.', '', sql_content)
    sql_content = re.sub(r'\[', '', sql_content)
    sql_content = re.sub(r'\]', '', sql_content)
    
    # Convert IDENTITY to AUTOINCREMENT
    sql_content = re.sub(r'int IDENTITY\(1,1\)', 'INTEGER PRIMARY KEY AUTOINCREMENT', sql_content)
    
    # Convert data types
    sql_content = re.sub(r'varchar\(\d+\)', 'TEXT', sql_content)
    sql_content = re.sub(r'text', 'TEXT', sql_content, flags=re.IGNORECASE)
    sql_content = re.sub(r'datetime', 'TEXT', sql_content)
    sql_content = re.sub(r'date', 'TEXT', sql_content)
    sql_content = re.sub(r'decimal\(\d+,\s*\d+\)', 'REAL', sql_content)
    
    # Remove complex PRIMARY KEY constraints if AUTOINCREMENT already set
    sql_content = re.sub(r',\s*PRIMARY KEY CLUSTERED.*?\) ON PRIMARY', '', sql_content, flags=re.DOTALL)
    
    # Remove ON PRIMARY clauses
    sql_content = re.sub(r'ON PRIMARY', '', sql_content)
    sql_content = re.sub(r'TEXTIMAGE_ON PRIMARY', '', sql_content)
    
    # Remove WITH clauses
    sql_content = re.sub(r'WITH \(.*?\)', '', sql_content, flags=re.DOTALL)
    
    # Clean up extra whitespace and semicolons
    sql_content = re.sub(r'\s+', ' ', sql_content)
    sql_content = re.sub(r';\s*;+', ';', sql_content)
    
    return sql_content

def create_database(schema_file, db_name='zoo.db'):
    """Create SQLite database from converted schema"""
    
    print(f"Reading schema from {schema_file}...")
    with open(schema_file, 'r', encoding='utf-16-le') as f:
        sql_content = f.read()
    
    print("Converting SQL Server schema to SQLite...")
    sqlite_schema = convert_sql_server_to_sqlite(sql_content)
    
    # Split into individual CREATE TABLE statements
    create_statements = re.findall(r'CREATE TABLE.*?;', sqlite_schema, re.DOTALL | re.IGNORECASE)
    
    print(f"Found {len(create_statements)} tables to create")
    
    # Create database
    print(f"Creating database {db_name}...")
    conn = sqlite3.connect(db_name)
    cursor = conn.cursor()
    
    # Execute each CREATE TABLE statement
    for statement in create_statements:
        # Clean up the statement
        statement = statement.strip()
        if statement:
            try:
                # Extract table name for logging
                table_match = re.search(r'CREATE TABLE (\w+)', statement, re.IGNORECASE)
                table_name = table_match.group(1) if table_match else "unknown"
                
                print(f"  Creating table: {table_name}")
                cursor.execute(statement)
            except sqlite3.Error as e:
                print(f"  Error creating table: {e}")
                print(f"  Statement: {statement[:200]}...")
    
    conn.commit()
    print("Database schema created successfully!")
    
    return conn

def import_csv_data(conn, csv_file, table_name):
    """Import properly formatted CSV data into specified table"""
    
    print(f"Importing {csv_file} into {table_name}...")
    
    cursor = conn.cursor()
    
    try:
        # Get column names from the table itself
        cursor.execute(f"PRAGMA table_info({table_name})")
        columns_info = cursor.fetchall()
        column_names = [col[1] for col in columns_info]
        
        print(f"  Table columns: {column_names}")
        
        with open(csv_file, 'r', encoding='utf-8-sig') as f:  # utf-8-sig handles BOM
            csv_reader = csv.reader(f)
            
            # Quote all column names to avoid reserved keyword issues
            quoted_columns = [f'"{col}"' for col in column_names]
            
            # Create placeholder string for INSERT
            placeholders = ','.join(['?' for _ in column_names])
            insert_sql = f"INSERT INTO {table_name} ({','.join(quoted_columns)}) VALUES ({placeholders})"
            
            # Import rows
            row_count = 0
            for row in csv_reader:
                # Convert empty strings to None for NULL values
                row = [None if (val == '' or val == 'NULL') else val for val in row]
                
                # Ensure we have the right number of columns
                if len(row) != len(column_names):
                    print(f"  Warning: Skipping row with {len(row)} values (expected {len(column_names)})")
                    continue
                
                try:
                    cursor.execute(insert_sql, row)
                    row_count += 1
                except sqlite3.Error as e:
                    print(f"  Error inserting row: {e}")
                    continue
            
            conn.commit()
            print(f"  ✓ Imported {row_count} rows into {table_name}")
            
    except Exception as e:
        print(f"  Error importing {csv_file}: {e}")
        import traceback
        traceback.print_exc()
        conn.rollback()

def main():
    """Main execution"""
    
    print("=" * 60)
    print("SQLite Database Creation and CSV Import Tool")
    print("=" * 60)
    
    # Create database from schema
    conn = create_database('ZooSimulationDB_Schema.sql', 'zoo.db')
    
    # Import seed data from CSV files
    seed_tables = {
        'Animals.csv': 'Animals',
        'Staff.csv': 'Staff',
        'Locations.csv': 'Locations',
        'TicketPricing.csv': 'TicketPricing',
        'Habitats.csv': 'Habitats'
    }
    
    print("\n" + "=" * 60)
    print("Importing seed data from CSV files...")
    print("=" * 60)
    
    for csv_file, table_name in seed_tables.items():
        import_csv_data(conn, csv_file, table_name)
    
    # Verify data
    print("\n" + "=" * 60)
    print("Verifying imported data...")
    print("=" * 60)
    
    cursor = conn.cursor()
    for table_name in seed_tables.values():
        cursor.execute(f"SELECT COUNT(*) FROM {table_name}")
        count = cursor.fetchone()[0]
        print(f"  {table_name}: {count} rows")
    
    conn.close()
    
    print("\n" + "=" * 60)
    print("Database created successfully: zoo.db")
    print("=" * 60)

if __name__ == "__main__":
    main()
