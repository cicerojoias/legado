# 📚 Documentação do Projeto Legado - Cícero Joias

## 📖 Documentação Ativa

### Arquitetura e Design
- **[LEGADO_soul.md](./LEGADO_soul.md)** - Alma e princípios do projeto
- **[LEGADO_roadmap.md](./LEGADO_roadmap.md)** - Roadmap e direções futuras

### Decisões de Arquitetura (ADR)
- **[0001-soft-delete-lancamentos.md](./adr/0001-soft-delete-lancamentos.md)** - Soft delete em lançamentos
- **[0002-trava-24h-sem-override-super-admin.md](./adr/0002-trava-24h-sem-override-super-admin.md)** - Trava de edição de 24h

### Configurações e guias
- **[orcamento-presets.md](./orcamento-presets.md)** - Presets para orçamentos
- **[whatsapp-template-setup-guide.md](./whatsapp-template-setup-guide.md)** - Como criar e aprovar modelos de mensagem na Meta (fora da janela de 24 h)
- **[notificacoes-guia.md](./notificacoes-guia.md)** - Notificações push: configuração e testes
- **[notificacoes-push-diagnostico.md](./notificacoes-push-diagnostico.md)** - Notificações push: diagnóstico de problemas
- **[github-actions-cron-setup.md](./github-actions-cron-setup.md)** - Resumo financeiro diário via GitHub Actions (passo a passo)
- **[CHECKLIST-CRON.md](./CHECKLIST-CRON.md)** - Versão rápida (5 min) do guia acima

### Melhorias, análises e otimização
- **[PLANO-ATENDENTE-IA.md](./PLANO-ATENDENTE-IA.md)** - Aprimorar a IA do WhatsApp com as dúvidas frequentes reais (em andamento)
- **[PLANO-SEGURANCA-REPO.md](./PLANO-SEGURANCA-REPO.md)** - Segredos no repositório público: auditoria e troca (em andamento, prioridade)
- **[PLANO-TRIAGEM-IA.md](./PLANO-TRIAGEM-IA.md)** - IA decide responder ou acionar a equipe, e lembretes (decisões fechadas em 04/12/2026; revisão 2 em chat novo antes de construir)
- **[PLANO-PIX-WHATSAPP.md](./PLANO-PIX-WHATSAPP.md)** - Cobrar e confirmar Pix pelo WhatsApp (Mercado Pago escolhido; núcleo pronto na ramificação `pix-whatsapp`, faltam ações, telas e publicação)
- **[PLANO-ENTREGA-C.md](./PLANO-ENTREGA-C.md)** - Entrega C do WhatsApp (IA): plano e decisões abertas (18/12/2026)
- **[PLANO-CALENDARIO-LOJA.md](./PLANO-CALENDARIO-LOJA.md)** - Domingo e feriados para a IA (agenda, cartão do sábado, notificação, segurança): Etapa 1 (sem banco) implementada em 28/11; faltam testes pagos da IA, variável na Vercel e deploy
- **[ATENDENTE-IA-FAQ.md](./ATENDENTE-IA-FAQ.md)** - Rascunho das perguntas frequentes e respostas para a IA (aprovado em 28/11)
- **[PLANO-LOJA-USUARIOS.md](./PLANO-LOJA-USUARIOS.md)** - Conclusão da unificação dos usuários em Santa Rita.
- **[PLANO-COMPRAS-PARCELADAS.md](./PLANO-COMPRAS-PARCELADAS.md)** - Compras no cartão e parcelas (só ADMIN+): regras fechadas, implementado nas v0.19.0 e v0.19.1 (aba "A pagar" em Lançamentos, cadastro dentro do Registrar, botão de cartão e aviso em Hoje)
- **[melhorias.md](./melhorias.md)** - Registro de melhorias implementadas
- **[LEGADO_analise_abr2026.md](./LEGADO_analise_abr2026.md)** - Auditoria estratégica de abril/2026 (v0.18.39)
- **[PLANO-OTIMIZACAO.md](./PLANO-OTIMIZACAO.md)** - Otimização de outubro/2026 (v0.18.85 → v0.18.91): velocidade, segurança, organização, com antes/depois

## 🗄️ Documentação Arquivada

Documentos históricos e de implementação que foram movidos para referência futura:

### Brainstorms e Planejamentos
- `BRAINSTORM_modulo4_whatsapp_ia.md` - Brainstorm módulo WhatsApp IA
- `BRAINSTORM_modulo_whatsapp_inbox.md` - Brainstorm módulo WhatsApp Inbox

### Implementações
- `PHASE_1_IMPLEMENTATION_SUMMARY.md` - Resumo implementação Fase 1
- `PHASE_2_IMPLEMENTATION_SUMMARY.md` - Resumo implementação Fase 2
- `MENU_AUTOMATICO_IMPLEMENTACAO.md` - Implementação menu automático
- `MENU_AUTOMATICO_GUIA_RAPIDO.md` - Guia rápido do menu automático

### Diagnósticos e Correções
- `DIAGNOSTICO_REALTIME_WAB.md` - Diagnóstico realtime WAB
- `CORRECAO_STATUS_LEITURA_WHATSAPP.md` - Correção status leitura
- `REALTIME_QUICK_START.md` - Quick start realtime

### Atendimento
- `LEGADO_atendimento.md` - Regras de atendimento antigas (substituídas pela base de conhecimento do código em 28/11/2026)

### Relatórios
- `WHATSAPP_OPTIMIZATION_REPORT.md` - Relatório de otimização WhatsApp
- `LIMPEZA_OTIMIZACAO_RESUMO.md` - Limpeza do projeto de fevereiro/2025 (v0.18.18)

### Testes
- `LEGADO_flowchart_testes.md` - Fluxograma de testes

> **Nota:** Estes documentos estão arquivados para referência histórica. Para documentação atual, consulte os arquivos na raiz da pasta `docs/`.

## 📋 Changelog

O changelog completo e unificado do projeto está localizado na raiz do repositório:
- **[CHANGELOG.md](../CHANGELOG.md)** - Histórico completo de todas as versões (unificado em Fevereiro 2026). Fica só no computador (está no `.gitignore`), por isso não aparece no GitHub.
- A fonte oficial de cada versão é o `CHANGELOG_RESUMIDO` em `src/app/(protected)/perfil/page.tsx` (a tela Perfil mostra as 3 últimas).
