/**
 * Mencao em comentario: o link Markdown `[@Nome](mention:<uuid>)`. E Markdown valido,
 * o editor mostra como "@Nome", e o trigger `notify_comment` le o mesmo formato.
 */

export type MentionPerson = { userId: string; name: string };

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const MENTION_LINK = new RegExp(`\\[@([^\\]]*)\\]\\(mention:(${UUID})\\)`, "g");

/** Colchetes no nome quebrariam o link. */
const cleanName = (name: string) => name.replace(/[[\]]/g, "").trim() || "pessoa";

export function mentionLink(person: MentionPerson) {
  return `[@${cleanName(person.name)}](mention:${person.userId})`;
}

export function mentionedIds(markdown: string): string[] {
  return [...new Set([...markdown.matchAll(MENTION_LINK)].map((match) => match[2]))];
}

/** Texto para editar: os links voltam a ser "@Nome". */
export function mentionsToPlain(markdown: string) {
  return markdown.replace(MENTION_LINK, (_all, name: string) => `@${name}`);
}

/**
 * O caminho inverso, ao enviar: cada "@Nome" de quem foi escolhido na lista vira
 * link. Nomes mais longos primeiro, para "@Ana Paula" nao virar "@Ana" + " Paula".
 */
export function plainToMentions(text: string, people: MentionPerson[]) {
  const sorted = [...people].sort((a, b) => cleanName(b.name).length - cleanName(a.name).length);
  let out = "";
  let index = 0;
  while (index < text.length) {
    // Link ja existente fica como esta.
    MENTION_LINK.lastIndex = index;
    const existing = MENTION_LINK.exec(text);
    if (existing && existing.index === index) {
      out += existing[0];
      index += existing[0].length;
      continue;
    }
    const startsWord = index === 0 || /[\s([{>"']/.test(text[index - 1]);
    if (text[index] === "@" && startsWord) {
      const rest = text.slice(index + 1);
      const person = sorted.find((candidate) => {
        const name = cleanName(candidate.name);
        if (!rest.toLowerCase().startsWith(name.toLowerCase())) return false;
        const next = rest[name.length];
        return next === undefined || !/[\p{L}\p{N}_-]/u.test(next);
      });
      if (person) {
        out += mentionLink(person);
        index += 1 + cleanName(person.name).length;
        continue;
      }
    }
    out += text[index];
    index += 1;
  }
  return out;
}

/** O termo depois do "@" que esta sendo digitado, para abrir a lista de pessoas. */
export function mentionQuery(text: string, caret: number): { start: number; query: string } | null {
  const before = text.slice(0, caret);
  const match = /(^|[\s([{>"'])@([\p{L}\p{N}_.-]*(?: [\p{L}\p{N}_.-]*)?)$/u.exec(before);
  if (!match) return null;
  return { start: caret - match[2].length - 1, query: match[2] };
}
