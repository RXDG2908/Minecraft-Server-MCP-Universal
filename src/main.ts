#!/usr/bin/env node

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { setupStdioFiltering } from './stdio-filter.js';
import { log } from './logger.js';
import { parseConfig } from './config.js';
import { BotConnection } from './bot-connection.js';
import { ToolFactory } from './tool-factory.js';
import { MessageStore } from './message-store.js';
import { registerPositionTools } from './tools/position-tools.js';
import { registerInventoryTools } from './tools/inventory-tools.js';
import { registerBlockTools } from './tools/block-tools.js';
import { registerEntityTools } from './tools/entity-tools.js';
import { registerChatTools } from './tools/chat-tools.js';
import { registerFlightTools } from './tools/flight-tools.js';
import { registerGameStateTools } from './tools/gamestate-tools.js';
import { registerCraftingTools } from './tools/crafting-tools.js';
import { registerFurnaceTools } from './tools/furnace-tools.js';
import { registerAdminTools } from './tools/admin-tools.js';
import { registerBuildTools } from './tools/build-tools.js';
import { registerProTools } from './tools/pro-tools.js';
import { registerMusicTools } from './tools/music-tools.js';
import { registerPluginLibraryTools } from './tools/plugin-library-tools.js';
import { registerMapTools } from './tools/map-tools.js';
import { registerKnowledgeTools } from './tools/knowledge-tools.js';
import { ServerContext, loadProfiles } from './admin/context.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

setupStdioFiltering();

process.on('unhandledRejection', (reason) => {
  log('error', `Unhandled rejection: ${reason}`);
});

process.on('uncaughtException', (error) => {
  log('error', `Uncaught exception: ${error}`);
});

async function main() {
  const config = parseConfig();
  const messageStore = new MessageStore();

  const connection = new BotConnection(
    config,
    {
      onLog: log,
      onChatMessage: (username, message) => messageStore.addMessage(username, message)
    }
  );

  if (config.bot) {
    connection.connect();
  }

  const server = new McpServer({
    name: "minecraft-mcp-server",
    version: "2.2.0"
  });

  const factory = new ToolFactory(server, connection);
  const getBot = () => connection.getBot()!;

  if (config.bot) {
    registerPositionTools(factory, getBot);
    registerInventoryTools(factory, getBot);
    registerBlockTools(factory, getBot);
    registerEntityTools(factory, getBot);
    registerChatTools(factory, getBot, messageStore);
    registerFlightTools(factory, getBot);
    registerGameStateTools(factory, getBot);
    registerCraftingTools(factory, getBot);
    registerFurnaceTools(factory, getBot);
  }

  if (config.admin) {
    const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
    const serverDir = config.serverDir ? path.resolve(config.serverDir) : path.join(packageRoot, 'server');
    const ctx = new ServerContext({
      serverDir,
      javaPath: config.java,
      memory: config.memory,
      rconHost: config.rconHost,
      rconPort: config.rconPort,
      rconPassword: config.rconPassword,
      mcVersion: config.mcVersion
    }, log);
    const active = loadProfiles().active;
    if (!config.serverDir && active && active !== 'default') {
      try {
        ctx.useProfile(active);
      } catch (err) {
        log('error', `Could not restore profile ${active}: ${err}`);
      }
    }
    registerAdminTools(factory, ctx);
    registerBuildTools(factory, ctx);
    registerProTools(factory, ctx);
    registerMusicTools(factory, ctx);
    registerPluginLibraryTools(factory, ctx);
    registerMapTools(factory, ctx);
    registerKnowledgeTools(factory, ctx);
    log('info', `Admin tools enabled. Server dir: ${ctx.server.serverDir}`);
  }

  process.stdin.on('end', () => {
    connection.cleanup();
    log('info', 'MCP Client has disconnected. Shutting down...');
    process.exit(0);
  });

  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((error) => {
  log('error', `Fatal error in main(): ${error}`);
  process.exit(1);
});
