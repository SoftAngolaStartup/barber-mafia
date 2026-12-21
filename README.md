# Barber Mafia — Agendamento (v1.0)

App de marcação no telemóvel (barbeiro → serviço → data/hora → revisão), com a
marcação **guardada no servidor** (SQLite), confirmação pelo **WhatsApp** e bot
WhatsApp opcional (Baileys) — a mesma ideia do projecto da barbearia: quem
escreve ao número recebe um menu com botão para agendar.

Node.js + Express + SQLite. Sem build: o frontend é HTML/CSS/JS simples em
`public/`, servido pelo próprio servidor. Requer Node ≥ 22.

## Arrancar

```bash
npm install
cp .env.example .env     # edita: WHATSAPP_NUMBER, BASE_URL, PORT
npm start                # http://localhost:3001
npm run backup           # cópia da BD em data/backups/
```

- Saúde do servidor: `GET /api/health`

## Deploy grátis no Render (1 clique depois do login)

O repo está em <https://github.com/SoftAngolaStartup/barber-mafia> e o
`render.yaml` já define o serviço (plano **free**). Para ficar online:

1. Abre <https://dashboard.render.com/blueprint/new?repo=https://github.com/SoftAngolaStartup/barber-mafia> e liga a tua conta GitHub.
2. Confirma o serviço `barber-mafia` (build `npm install`, start `npm start`, health `/api/health`).
3. Em *Settings → Environment*, preenche `BASE_URL` (a URL `https://barber-mafia.onrender.com` que o Render der) e `WHATSAPP_NUMBER` (só dígitos, ex.: `244923000000`).
4. *Create Blueprint* — passado o build, o site está público nessa URL.

**Limites do plano grátis (a saber):** adormece após ~15 min sem pedidos (o
primeiro pedido demora ~1 min a acordar) e o disco é efémero — a BD SQLite
perde as marcações em cada redeploy/reinicio. Serve para testar/mostrar o
projecto; para uso real tinha de migrar a BD para um serviço externo
(Postgres grátis) ou um disco pago. O bot Baileys fica desligado aí
(`WHATSAPP_BOT=0`): precisa de um processo sempre acordado com a sessão
guardada, por isso corre-se melhor num PC/VPS.
- Na primeira execução cria `data/barber-mafia.db` com os 5 barbeiros e os 5
  serviços do desenho original (seg–sáb 08:00–20:00, pausa 13:00–14:00,
  domingo fechado). Edita-os directamente na BD (`barbers`, `services`,
  `work_hours`).

## Bot WhatsApp (opcional, Baileys por QR)

Põe `BASE_URL` com a URL pública (túnel/domínio — `localhost` só abre neste PC)
e `WHATSAPP_NUMBER` com o número da barbearia, depois:

```bash
npm run whatsapp   # arranca o site + bot; lê o QR no terminal
```

Lê o QR em **WhatsApp da barbearia → Definições → Dispositivos ligados**. A
partir daí, quem escrever ao número recebe a lista de serviços/preços e um
botão **📅 Agendar** que abre esta página. A sessão fica em
`data/whatsapp-auth` (ignorada pelo git). Sem isto, o botão "Enviar
confirmação pelo WhatsApp" na página usa um link `wa.me` com a mensagem já
preenchida (precisa de `WHATSAPP_NUMBER` configurado).

## Como funciona

| Ecrã | Ficheiro | API |
|---|---|---|
| 1 Barbeiro | `public/index.html` `#barber` | `GET /api/barbers` |
| 2 Serviço | `#service` | `GET /api/services` |
| 3 Data & hora | `#datetime` | `GET /api/availability?barber=&service=&date=` (horários ocupados vêm do servidor) |
| 4 Revisão + nome/telefone | `#review` | `POST /api/bookings` |
| Confirmação | `#confirm` | resposta traz `ref` (BM-####) e `token` |
| WhatsApp | `#whatsapp` | link `wa.me`; alterar = `POST /api/bookings/:token/reschedule`, cancelar = `.../cancel` |

O `token` fica guardado no telemóvel (`localStorage`): ao voltar, a app
mostra "A tua cita … — gerir" com as mesmas acções. Sem marcações duplicadas:
a criação corre numa transacção SQLite e volta a validar o horário livre.

## Estrutura

```
public/index.html        shell das 6 telas (sem lógica)
public/css/styles.css    desenho (mesmo do index.html original)
public/js/app.js         fluxo, estado e ecrã WhatsApp
public/js/api.js         cliente da API (timeout + erros legíveis)
public/js/format.js      Kz, datas pt-PT, escape de HTML
public/js/avatar.js      avatares SVG dos barbeiros
src/server.js            Express: API + estáticos + headers/CSP + rate limit
src/db.js                SQLite: esquema + dados de exemplo
src/booking.js           disponibilidade, criar/cancelar/reagendar (transacções)
src/whatsapp-bot.js      bot Baileys (menu com botão Agendar)
src/time.js              datas locais Luanda + telefone AO
src/backup.js            cópia da BD para data/backups/
```

## API

| Rota | Descrição |
|---|---|
| `GET /api/health` | `ok` + hora |
| `GET /api/config` | nome da loja, número WhatsApp, `today` |
| `GET /api/barbers` · `GET /api/services` | listas activas |
| `GET /api/availability?barber=&service=&date=YYYY-MM-DD` | `{closed, slots:[{start_min,hhmm,available}]}` |
| `POST /api/bookings` | `{barberId,serviceId,date,start_min,name,phone}` → 201 + `ref`/`token` (400 dados, 409 ocupado, 429 limite por telefone) |
| `GET /api/bookings/:token` | a tua marcação |
| `POST /api/bookings/:token/cancel` | cancela (liberta o horário) |
| `POST /api/bookings/:token/reschedule` | `{date,start_min}` — mesmo barbeiro/serviço |

## Notas e limites

- Uma marcação = um serviço (como no desenho original); sem pagamento nem
  painel de administração — para isso, adaptar o projecto `barbearia-marcacoes`.
- Datas em hora local de Luanda (UTC+1, sem horário de verão): data +
  minutos desde a meia-noite.
- Em produção usa HTTPS e põe `BASE_URL` com `https://`; a sessão do bot e a
  BD são as únicas coisas com estado (`data/` está no `.gitignore`).
- O `index.original.html` é o ficheiro único de onde este projecto nasceu
  (mockup sem servidor) — guarda-o como referência de desenho.
