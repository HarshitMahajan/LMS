import { inquiryBody } from "@/domain/contracts";
import { clientAddress } from "@/server/auth";
import { handle, readBody } from "@/server/http";
import { inquiry } from "@/server/services/public";

export const POST = handle(async ({ req }) => inquiry(await readBody(req, inquiryBody), clientAddress(req)));
