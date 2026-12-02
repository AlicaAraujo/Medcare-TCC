export class NotificationError extends Error {}
export function notificationTestError(failure: unknown): NotificationError {
  const details = failure as { message?: string; code?: string } | null;
  const message = String(details?.message ?? '');
  const code = String(details?.code ?? '');
  // Somente no desenvolvimento: o erro nativo, sem incluir conteúdo dos lembretes.
  if (typeof __DEV__ !== 'undefined' && __DEV__)
    console.warn(`[MedCare: notificações] ${code || 'sem código'}: ${message}`);
  if (
    /^Permita|^O limite de (lembretes|adiamentos|avisos adicionais)|^As notificações estão disponíveis|^Os alarmes precisam/.test(
      message,
    )
  )
    return new NotificationError(message);
  if (/exact.*alarm|SCHEDULE_EXACT_ALARM/i.test(`${code} ${message}`))
    return new NotificationError(
      'O Android bloqueou o agendamento no horário exato. Confira a permissão de alarmes e lembretes nas configurações do aplicativo.',
    );
  if (/permission|denied|not authorized|not allowed/i.test(`${code} ${message}`))
    return new NotificationError(
      'Não foi possível obter a permissão de notificações. Toque em Abrir configurações e permita as notificações deste aplicativo.',
    );
  return new NotificationError(
    'Não foi possível agendar o alarme neste aparelho. Tente novamente; se continuar, envie o erro [MedCare: notificações] do terminal.',
  );
}
