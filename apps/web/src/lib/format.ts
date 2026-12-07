export function formatarPontos(valor: number): string {
  return valor.toLocaleString('pt-BR');
}

export function formatarContagemRegressiva(isoAlvo: string, agoraMs = Date.now()): string {
  const diffMs = new Date(isoAlvo).getTime() - agoraMs;
  if (Number.isNaN(diffMs) || diffMs <= 0) {
    return 'encerrado';
  }

  const totalMin = Math.floor(diffMs / 60000);
  const dias = Math.floor(totalMin / (60 * 24));
  const horas = Math.floor((totalMin % (60 * 24)) / 60);
  const minutos = totalMin % 60;

  if (dias > 0) {
    return horas > 0 ? `${dias}d ${horas}h` : `${dias}d`;
  }
  if (horas > 0) {
    return `${horas}h${String(minutos).padStart(2, '0')}`;
  }
  return `${Math.max(1, minutos)} min`;
}

export function formatarDataHoraCurta(iso: string): string {
  const data = new Date(iso);
  if (Number.isNaN(data.getTime())) return iso;
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(data);
}

export function formatarDataIsoCurta(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}`;
  }
  return isoDate;
}
