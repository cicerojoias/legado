// O main reserva o espaço da navegação. Só o histórico deve rolar.
export default function ConversationLayout({ children }: { children: React.ReactNode }) {
  return <div className="flex h-full min-h-0 flex-col overflow-clip">{children}</div>
}
