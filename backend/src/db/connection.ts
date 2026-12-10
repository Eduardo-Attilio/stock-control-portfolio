import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { getDatabaseUrl } from '../config/database';

// Create postgres connection
const queryClient = postgres(getDatabaseUrl(), {
    infer: true,
    connect_timeout: 5,
    connection: { statement_timeout: 12000, lock_timeout: 5000, idle_in_transaction_session_timeout: 15000 },
});

// Create drizzle instance
export const db = drizzle(queryClient);
