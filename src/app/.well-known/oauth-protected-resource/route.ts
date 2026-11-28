import { generateProtectedResourceMetadata, metadataCorsOptionsRequestHandler } from "mcp-handler";

export const GET = () =>
  Response.json(
    generateProtectedResourceMetadata({
      authServerUrls: [`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1`],
      resourceUrl: `${process.env.APP_URL}/api/mcp`,
    }),
    { headers: { "Access-Control-Allow-Origin": "*" } },
  );

export const OPTIONS = metadataCorsOptionsRequestHandler();
