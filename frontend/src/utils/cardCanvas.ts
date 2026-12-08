import type { PersonData } from '@/types/medical'

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Falha ao carregar imagem do QR Code'))
    img.src = src
  })
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text
  let out = text
  while (out.length > 3 && ctx.measureText(`${out}…`).width > maxWidth) out = out.slice(0, -1)
  return `${out}…`
}

function drawWrappedLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines: number,
): number {
  const words = text.split(/\s+/).filter(Boolean)
  let line = ''
  let lines = 0
  let curY = y
  for (let i = 0; i < words.length; i++) {
    const test = line ? `${line} ${words[i]}` : words[i]
    if (ctx.measureText(test).width > maxWidth && line) {
      lines++
      if (lines >= maxLines) {
        ctx.fillText(truncateText(ctx, `${line} ${words[i]}`, maxWidth), x, curY)
        return curY + lineHeight
      }
      ctx.fillText(line, x, curY)
      curY += lineHeight
      line = words[i]
    } else {
      line = test
    }
  }
  if (line) {
    ctx.fillText(truncateText(ctx, line, maxWidth), x, curY)
    curY += lineHeight
  }
  return curY
}

/**
 * Gera uma imagem PNG (Frente + Verso CR80) 100% no navegador via Canvas.
 * Nenhuma informação médica é enviada a servidores.
 */
export async function renderCardPngDataUrl(data: PersonData, qrDataUrl: string): Promise<string> {
  const cardW = 856
  const cardH = 540
  const pad = 48
  const gap = 44
  const totalW = cardW + pad * 2
  const totalH = cardH * 2 + pad * 2 + gap + 48

  const canvas = document.createElement('canvas')
  canvas.width = totalW
  canvas.height = totalH
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas 2D indisponível no navegador.')

  // Fundo externo limpo
  ctx.fillStyle = '#F1F5F9'
  ctx.fillRect(0, 0, totalW, totalH)

  ctx.fillStyle = '#475569'
  ctx.font = '600 18px system-ui, -apple-system, sans-serif'
  ctx.fillText('FRENTE · Carteira Médica CR80 (85,6 × 54 mm)', pad, pad - 14)

  // === FRENTE ===
  const fx = pad
  const fy = pad
  ctx.save()
  roundRect(ctx, fx, fy, cardW, cardH, 28)
  ctx.fillStyle = '#FFFFFF'
  ctx.fill()
  ctx.strokeStyle = '#CBD5E1'
  ctx.lineWidth = 2
  ctx.stroke()
  ctx.clip()

  // Faixa superior clínica
  const headerGrad = ctx.createLinearGradient(fx, fy, fx + cardW, fy + 116)
  headerGrad.addColorStop(0, '#0F1B33')
  headerGrad.addColorStop(0.55, '#122646')
  headerGrad.addColorStop(1, '#0F766E')
  ctx.fillStyle = headerGrad
  ctx.fillRect(fx, fy, cardW, 118)

  // Título MedQR
  ctx.fillStyle = '#5EEAD4'
  ctx.font = '700 16px system-ui, -apple-system, sans-serif'
  ctx.fillText('IDENTIFICAÇÃO MÉDICA DE EMERGÊNCIA', fx + 34, fy + 44)
  ctx.fillStyle = '#FFFFFF'
  ctx.font = '800 32px system-ui, -apple-system, sans-serif'
  ctx.fillText('MedQR', fx + 34, fy + 86)

  // Tipo sanguíneo em destaque
  const blood = `${data.medical.blood_type ?? ''}${data.medical.rh_factor ?? ''}`.trim() || '—'
  roundRect(ctx, fx + cardW - 154, fy + 22, 122, 74, 18)
  ctx.fillStyle = '#D62839'
  ctx.fill()
  ctx.fillStyle = '#FFE4E6'
  ctx.font = '700 12px system-ui, -apple-system, sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText('SANGUE', fx + cardW - 93, fy + 44)
  ctx.fillStyle = '#FFFFFF'
  ctx.font = '800 34px system-ui, -apple-system, sans-serif'
  ctx.fillText(blood, fx + cardW - 93, fy + 82)
  ctx.textAlign = 'left'

  // Nome e dados básicos
  const name = data.personal.full_name.trim() || 'Paciente sem nome'
  ctx.fillStyle = '#0F172A'
  ctx.font = '800 30px system-ui, -apple-system, sans-serif'
  ctx.fillText(truncateText(ctx, name, cardW - 68), fx + 34, fy + 168)

  const metaParts = [
    data.personal.birth_date ? `Nasc.: ${data.personal.birth_date}` : '',
    [data.personal.city, data.personal.state].filter(Boolean).join('/'),
    data.medical.organ_donor === 'sim' ? 'Doador de órgãos' : '',
  ].filter(Boolean)
  ctx.fillStyle = '#475569'
  ctx.font = '500 19px system-ui, -apple-system, sans-serif'
  ctx.fillText(truncateText(ctx, metaParts.join(' · ') || 'Identificação offline (Protocolo MQ1)', cardW - 68), fx + 34, fy + 202)

  // Bloco de alergias (alerta vermelho)
  const allergies = [
    ...(data.medical.drug_allergies ?? []),
    ...(data.medical.food_allergies ?? []),
    ...(data.medical.drug_intolerances ?? []),
  ].filter(Boolean)
  roundRect(ctx, fx + 34, fy + 224, cardW - 68, 92, 16)
  ctx.fillStyle = allergies.length ? '#FEF2F2' : '#F8FAFC'
  ctx.fill()
  ctx.strokeStyle = allergies.length ? '#FECACA' : '#E2E8F0'
  ctx.lineWidth = 2
  ctx.stroke()

  ctx.fillStyle = allergies.length ? '#B91C1C' : '#64748B'
  ctx.font = '800 14px system-ui, -apple-system, sans-serif'
  ctx.fillText('ALERGIAS / INTOLERÂNCIAS', fx + 52, fy + 250)
  ctx.fillStyle = allergies.length ? '#7F1D1D' : '#475569'
  ctx.font = '700 20px system-ui, -apple-system, sans-serif'
  drawWrappedLines(
    ctx,
    allergies.length ? allergies.join(' · ') : 'Nenhuma alergia informada',
    fx + 52,
    fy + 280,
    cardW - 104,
    24,
    2,
  )

  // Condições + Contato de emergência lado a lado
  const conditions = [
    ...(data.medical.chronic_diseases ?? []),
    ...(data.medical.neurological_conditions ?? []),
    ...(data.medical.cardiovascular_conditions ?? []),
    ...(data.medical.respiratory_conditions ?? []),
    ...(data.medical.ongoing_treatments ?? []),
    ...(data.medical.implants ?? []),
    ...(data.medical.other_conditions ?? []),
  ].filter(Boolean)
  const colW = (cardW - 88) / 2

  roundRect(ctx, fx + 34, fy + 334, colW, 130, 16)
  ctx.fillStyle = '#F8FAFC'
  ctx.fill()
  ctx.strokeStyle = '#E2E8F0'
  ctx.stroke()
  ctx.fillStyle = '#0F766E'
  ctx.font = '800 14px system-ui, -apple-system, sans-serif'
  ctx.fillText('CONDIÇÕES CLÍNICAS', fx + 52, fy + 362)
  ctx.fillStyle = '#1E293B'
  ctx.font = '600 18px system-ui, -apple-system, sans-serif'
  drawWrappedLines(
    ctx,
    conditions.length ? conditions.join(', ') : 'Não informadas',
    fx + 52,
    fy + 392,
    colW - 36,
    24,
    3,
  )

  const ec = data.emergency_contacts[0]
  roundRect(ctx, fx + 54 + colW, fy + 334, colW, 130, 16)
  ctx.fillStyle = '#F0FDFA'
  ctx.fill()
  ctx.strokeStyle = '#99F6E4'
  ctx.stroke()
  ctx.fillStyle = '#0F766E'
  ctx.font = '800 14px system-ui, -apple-system, sans-serif'
  ctx.fillText('CONTATO DE EMERGÊNCIA', fx + 72 + colW, fy + 362)
  ctx.fillStyle = '#0F172A'
  ctx.font = '700 20px system-ui, -apple-system, sans-serif'
  ctx.fillText(truncateText(ctx, ec?.name || 'Não informado', colW - 36), fx + 72 + colW, fy + 394)
  ctx.fillStyle = '#334155'
  ctx.font = '600 18px system-ui, -apple-system, sans-serif'
  ctx.fillText(truncateText(ctx, ec?.phone || '', colW - 36), fx + 72 + colW, fy + 424)
  if (ec?.relationship) {
    ctx.fillStyle = '#64748B'
    ctx.font = '500 15px system-ui, -apple-system, sans-serif'
    ctx.fillText(truncateText(ctx, ec.relationship, colW - 36), fx + 72 + colW, fy + 448)
  }

  // Rodapé frente
  ctx.fillStyle = '#64748B'
  ctx.font = '600 14px system-ui, -apple-system, sans-serif'
  ctx.fillText('Vire o cartão para escanear o QR Code offline (Protocolo MQ1)', fx + 34, fy + cardH - 24)
  ctx.restore()

  // === VERSO ===
  const by = fy + cardH + gap + 32
  ctx.fillStyle = '#475569'
  ctx.font = '600 18px system-ui, -apple-system, sans-serif'
  ctx.fillText('VERSO · QR Code Offline (Escaneie sem internet em medqr.isolutionstech.com.br/ler)', pad, by - 14)

  ctx.save()
  roundRect(ctx, fx, by, cardW, cardH, 28)
  ctx.fillStyle = '#FFFFFF'
  ctx.fill()
  ctx.strokeStyle = '#CBD5E1'
  ctx.lineWidth = 2
  ctx.stroke()
  ctx.clip()

  // Área do QR Code (grande e nítido)
  const qrSize = 390
  const qrX = fx + 36
  const qrY = by + (cardH - qrSize) / 2
  roundRect(ctx, qrX - 10, qrY - 10, qrSize + 20, qrSize + 20, 20)
  ctx.fillStyle = '#FFFFFF'
  ctx.fill()
  ctx.strokeStyle = '#E2E8F0'
  ctx.lineWidth = 2
  ctx.stroke()

  const qrImg = await loadImage(qrDataUrl)
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(qrImg, qrX, qrY, qrSize, qrSize)

  // Coluna direita do verso
  const rx = qrX + qrSize + 40
  const rw = fx + cardW - rx - 34
  ctx.fillStyle = '#0F766E'
  ctx.font = '800 16px system-ui, -apple-system, sans-serif'
  ctx.fillText('LEITURA 100% OFFLINE', rx, by + 92)

  ctx.fillStyle = '#0F172A'
  ctx.font = '800 26px system-ui, -apple-system, sans-serif'
  drawWrappedLines(ctx, 'Ficha médica completa neste QR Code', rx, by + 130, rw, 32, 2)

  ctx.fillStyle = '#475569'
  ctx.font = '500 17px system-ui, -apple-system, sans-serif'
  let nextY = drawWrappedLines(
    ctx,
    'Os dados clínicos estão armazenados dentro do próprio QR Code (Protocolo MQ1). Funciona mesmo sem sinal de internet.',
    rx,
    by + 210,
    rw,
    24,
    4,
  )

  if (data.medications.length > 0) {
    nextY += 16
    ctx.fillStyle = '#0F766E'
    ctx.font = '800 14px system-ui, -apple-system, sans-serif'
    ctx.fillText('MEDICAÇÕES EM USO', rx, nextY)
    ctx.fillStyle = '#1E293B'
    ctx.font = '600 16px system-ui, -apple-system, sans-serif'
    const medsSummary = data.medications.map((m) => [m.name, m.dosage].filter(Boolean).join(' ')).join(' · ')
    nextY = drawWrappedLines(ctx, medsSummary, rx, nextY + 24, rw, 22, 3)
  }

  if (data.additional_info?.trim()) {
    nextY += 14
    ctx.fillStyle = '#0F766E'
    ctx.font = '800 14px system-ui, -apple-system, sans-serif'
    ctx.fillText('OBSERVAÇÕES', rx, nextY)
    ctx.fillStyle = '#334155'
    ctx.font = '500 15px system-ui, -apple-system, sans-serif'
    drawWrappedLines(ctx, data.additional_info.trim(), rx, nextY + 22, rw, 20, 3)
  }

  ctx.fillStyle = '#0F766E'
  ctx.font = '700 15px system-ui, -apple-system, sans-serif'
  ctx.fillText('medqr.isolutionstech.com.br/ler', rx, by + cardH - 36)
  ctx.restore()

  return canvas.toDataURL('image/png')
}
