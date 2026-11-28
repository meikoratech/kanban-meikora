import { Body } from "@react-email/body";
import { Button } from "@react-email/button";
import { Container } from "@react-email/container";
import { Head } from "@react-email/head";
import { Heading } from "@react-email/heading";
import { Hr } from "@react-email/hr";
import { Html } from "@react-email/html";
import { Link } from "@react-email/link";
import { Preview } from "@react-email/preview";
import { Section } from "@react-email/section";
import { Text } from "@react-email/text";
import type { CSSProperties, ReactNode } from "react";
import { textosEmail as tx } from "./textos";

const cores = { texto: "#18181b", suave: "#71717a", borda: "#e4e4e7", fundo: "#f4f4f5", marca: "#18181b" };

const estilos = {
  body: { backgroundColor: cores.fundo, fontFamily: "Helvetica, Arial, sans-serif", margin: 0, padding: "24px 0" },
  container: { backgroundColor: "#ffffff", border: `1px solid ${cores.borda}`, borderRadius: 8, maxWidth: 560, padding: 24 },
  marca: { color: cores.suave, fontSize: 12, margin: "0 0 16px" },
  titulo: { color: cores.texto, fontSize: 18, lineHeight: "24px", margin: "0 0 4px" },
  task: { color: cores.texto, fontSize: 15, fontWeight: 600, margin: "0 0 16px" },
  campo: { color: cores.suave, fontSize: 13, lineHeight: "20px", margin: 0 },
  trecho: {
    borderLeft: `3px solid ${cores.borda}`,
    color: cores.texto,
    fontSize: 14,
    lineHeight: "20px",
    margin: "16px 0",
    paddingLeft: 12,
    whiteSpace: "pre-wrap",
  },
  botao: {
    backgroundColor: cores.marca,
    borderRadius: 6,
    color: "#ffffff",
    display: "inline-block",
    fontSize: 14,
    fontWeight: 600,
    padding: "10px 18px",
    textDecoration: "none",
  },
  hr: { borderColor: cores.borda, margin: "24px 0 12px" },
  rodape: { color: cores.suave, fontSize: 12, lineHeight: "18px", margin: 0 },
  secao: { color: cores.texto, fontSize: 14, fontWeight: 600, margin: "16px 0 4px" },
  item: { color: cores.texto, fontSize: 14, lineHeight: "20px", margin: "0 0 2px" },
} satisfies Record<string, CSSProperties>;

function Layout({ preview, children, footer, preferencesUrl }: {
  preview: string;
  children: ReactNode;
  footer: string;
  preferencesUrl?: string;
}) {
  return (
    <Html lang="pt-BR">
      <Head />
      <Preview>{preview}</Preview>
      <Body style={estilos.body}>
        <Container style={estilos.container}>
          <Text style={estilos.marca}>{tx.marca}</Text>
          {children}
          <Hr style={estilos.hr} />
          <Text style={estilos.rodape}>
            {footer}
            {preferencesUrl && (
              <>
                {" "}
                <Link href={preferencesUrl} style={{ color: cores.suave, textDecoration: "underline" }}>
                  {tx.preferencias}
                </Link>
              </>
            )}
          </Text>
        </Container>
      </Body>
    </Html>
  );
}

export type TaskEmailProps = {
  heading: string;
  identifier: string;
  title: string;
  fields: { label: string; value: string }[];
  excerptLabel: string | null;
  excerpt: string | null;
  taskUrl: string;
  preferencesUrl: string;
};

export function TaskEmail(props: TaskEmailProps) {
  return (
    <Layout preview={`${props.heading}: ${props.title}`} footer={tx.rodape} preferencesUrl={props.preferencesUrl}>
      <Heading as="h1" style={estilos.titulo}>{props.heading}</Heading>
      <Text style={estilos.task}>
        {props.identifier} · {props.title}
      </Text>
      {props.fields.map((field) => (
        <Text key={field.label} style={estilos.campo}>
          {field.label}: {field.value}
        </Text>
      ))}
      {props.excerpt && (
        <Text style={estilos.trecho}>
          {props.excerptLabel && <strong>{props.excerptLabel}: </strong>}
          {props.excerpt}
        </Text>
      )}
      <Section style={{ marginTop: 20 }}>
        <Button href={props.taskUrl} style={estilos.botao}>{tx.abrirTask}</Button>
      </Section>
    </Layout>
  );
}

export type AuthEmailProps = {
  heading: string;
  text: string;
  note: string;
  button?: { label: string; url: string };
  code?: string;
};

export function AuthEmail(props: AuthEmailProps) {
  return (
    <Layout preview={props.heading} footer={tx.auth.rodape}>
      <Heading as="h1" style={estilos.titulo}>{props.heading}</Heading>
      <Text style={{ ...estilos.item, margin: "8px 0 0" }}>{props.text}</Text>
      {props.code && (
        <Text style={{ ...estilos.task, fontFamily: "monospace", fontSize: 24, letterSpacing: 4, margin: "16px 0" }}>
          {props.code}
        </Text>
      )}
      {props.button && (
        <Section style={{ margin: "20px 0" }}>
          <Button href={props.button.url} style={estilos.botao}>{props.button.label}</Button>
        </Section>
      )}
      <Text style={estilos.campo}>{props.note}</Text>
    </Layout>
  );
}

export type DigestItem ={ identifier: string; title: string; detail: string; url: string };

export type DigestEmailProps = {
  heading: string;
  sections: { title: string; items: DigestItem[] }[];
  unreadText: string | null;
  tasksUrl: string;
  preferencesUrl: string;
};

export function DigestEmail(props: DigestEmailProps) {
  return (
    <Layout preview={props.heading} footer={tx.resumo.rodape} preferencesUrl={props.preferencesUrl}>
      <Heading as="h1" style={estilos.titulo}>{props.heading}</Heading>
      {props.sections.map((section) => (
        <Section key={section.title}>
          <Text style={estilos.secao}>{section.title}</Text>
          {section.items.map((item) => (
            <Text key={item.identifier} style={estilos.item}>
              <Link href={item.url} style={{ color: cores.texto }}>
                {item.identifier} · {item.title}
              </Link>{" "}
              <span style={{ color: cores.suave }}>{item.detail}</span>
            </Text>
          ))}
        </Section>
      ))}
      {props.unreadText && <Text style={{ ...estilos.item, marginTop: 16 }}>{props.unreadText}</Text>}
      <Section style={{ marginTop: 20 }}>
        <Button href={props.tasksUrl} style={estilos.botao}>{tx.abrirTasks}</Button>
      </Section>
    </Layout>
  );
}
