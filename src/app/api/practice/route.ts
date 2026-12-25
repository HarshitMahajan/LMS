import { handle } from "@/server/http";
import { practiceIndex } from "@/server/services/public";

export const GET = handle(async () => practiceIndex());
