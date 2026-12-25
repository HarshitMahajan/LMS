import { MAX_IMPORT_BYTES, importBody } from "@/domain/authoring";
import { handle, readBody, withUser } from "@/server/http";
import { importDraft, readDraftFile } from "@/server/services/authoring";

export const POST = handle(async ({ req, token }) => {
  // Refuse strangers before parsing a file of this size.
  await withUser(token, ["curriculum"], async () => null);
  // The file travels as a JSON string, whose escapes make it larger. The exact limit is applied to the file itself.
  const { revision, file } = await readBody(req, importBody, MAX_IMPORT_BYTES * 2);
  const read = readDraftFile(file);
  return withUser(token, ["curriculum"], (db, user) => importDraft(db, user, revision, read));
});
