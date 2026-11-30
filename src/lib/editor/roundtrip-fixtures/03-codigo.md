### Como reproduzir

Rode o comando `npm run dev` e depois:

```ts
const total = itens.reduce((soma, item) => soma + item.valor, 0);
if (total > 1000) {
  console.log(`Acima do limite: ${total}`);
}
```

```bash
supabase db push --dry-run
```
