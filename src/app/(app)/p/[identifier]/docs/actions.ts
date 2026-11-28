"use server";

import {
  archivePage,
  createPage,
  movePage,
  restorePageVersion,
  savePage,
  unarchivePage,
} from "@/server/services/pages";
import { createClient } from "@/server/supabase/server";

// So traduzem a chamada para o servico. Quem valida e o Zod, e quem autoriza e a RLS.

export async function createPageAction(input: unknown) {
  return createPage(await createClient(), input);
}

export async function savePageAction(input: unknown) {
  return savePage(await createClient(), input);
}

export async function restorePageVersionAction(input: unknown) {
  return restorePageVersion(await createClient(), input);
}

export async function movePageAction(input: unknown) {
  return movePage(await createClient(), input);
}

export async function archivePageAction(input: unknown) {
  return archivePage(await createClient(), input);
}

export async function unarchivePageAction(input: unknown) {
  return unarchivePage(await createClient(), input);
}
