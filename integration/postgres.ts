import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/lib/generated/prisma/client";

function docker(args: string[], env = process.env) {
    return execFileSync("docker", args, { env, encoding: "utf8", windowsHide: true }).trim();
}

// Build every connection from a newly started container. Never accept an app URL.
export async function withPostgres(run: (createDatabase: (name: string) => PrismaClient) => Promise<void>) {
    const password = randomBytes(24).toString("hex");
    const container = docker([
        "run", "--rm", "--detach", "--publish", "127.0.0.1::5432",
        "--env", "POSTGRES_PASSWORD", "postgres:17-alpine",
    ], { ...process.env, POSTGRES_PASSWORD: password });
    const clients: PrismaClient[] = [];
    try {
        const address = docker(["port", container, "5432/tcp"]);
        if (!/^127\.0\.0\.1:\d+$/.test(address)) throw new Error("Expected a loopback PostgreSQL port.");
        for (let attempt = 0; ; attempt++) {
            try {
                docker(["exec", container, "pg_isready", "-h", "127.0.0.1", "-U", "postgres"]);
                break;
            } catch (error) {
                if (attempt >= 40) throw error;
                await delay(250);
            }
        }

        await run((name) => {
            if (!/^[a-z_]+$/.test(name)) throw new Error("Invalid test database name.");
            docker(["exec", container, "createdb", "-U", "postgres", name]);
            const server = `postgresql://postgres:${password}@${address}`;
            const connectionString = `${server}/${name}`;
            execFileSync(process.execPath, ["node_modules/prisma/build/index.js", "migrate", "deploy"], {
                // Keep both URLs inside the container, including when .env defines a shadow database.
                env: { ...process.env, DATABASE_URL: connectionString, SHADOW_DATABASE_URL: `${server}/postgres` },
                windowsHide: true,
            });
            const client = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
            clients.push(client);
            return client;
        });
    } finally {
        try {
            await Promise.all(clients.map((client) => client.$disconnect()));
        } finally {
            docker(["stop", "--time", "5", container]);
        }
    }
}
