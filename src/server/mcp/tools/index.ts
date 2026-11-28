import type { McpServer } from "@modelcontextprotocol/server";
import { createToolDefiner, type CreateDb } from "../kit";
import { registerPageTools } from "./pages";
import { registerReadTools } from "./read";
import { registerWriteTools } from "./write";

export function registerTools(server: McpServer, createDb: CreateDb) {
  const defineTool = createToolDefiner(server, createDb);
  registerReadTools(defineTool);
  registerWriteTools(defineTool);
  registerPageTools(defineTool);
}
