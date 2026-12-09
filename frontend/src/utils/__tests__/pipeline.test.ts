import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { B43_ALPHABET, b43Decode, b43Encode, b64uDecode, b64uEncode, gunzip, gzip, rawDeflate, rawInflate } from '../compression'
import { MQ2_KEY_MAP, buildPayload, payloadToPersonData, validatePayload } from '../medicalPayload'
import { MQ3_ZDICT, MQ3_ZDICT_SHA256 } from '../mq3Dict'
import { encodePayload, splitFragments } from '../qrEncoder'
import { progressOf, reassemble } from '../qrDecoder'
import { verifyPayloadSignature } from '../signature'

const fx = (n: string) => readFileSync(resolve(__dirname, '../../../../shared/fixtures', n), 'utf8')
const person = JSON.parse(fx('sample_person.json'))
const payload = JSON.parse(fx('sample_payload.json'))

describe('compatibilidade backend ⇄ frontend', () => {
  it('monta o mesmo payload que o Python', () => {
    expect(buildPayload(person, payload.issued_at)).toEqual(payload)
  })
  it('mantém MQ2_KEY_MAP e MQ3_ZDICT sincronizados com shared/schema/', () => {
    const sharedMap = JSON.parse(readFileSync(resolve(__dirname, '../../../../shared/schema/mq2_keymap.v1.json'), 'utf8'))
    expect(MQ2_KEY_MAP).toEqual(sharedMap)
    const sharedDict = readFileSync(resolve(__dirname, '../../../../shared/schema/mq3_zdict.v1.txt'))
    expect(sharedDict.length).toBeLessThanOrEqual(32_768)
    expect(Buffer.from(MQ3_ZDICT)).toEqual(sharedDict)
    expect(createHash('sha256').update(MQ3_ZDICT).digest('hex')).toBe(MQ3_ZDICT_SHA256)
  })
  it('lê QR legado MQ1 gerado pelo backend (GZIP)', async () => {
    const r = await reassemble([fx('sample_qr.txt')])
    expect(r.payload).toEqual(payload)
    expect(r.warnings).toEqual([])
  })
  it('lê QR legado MQ1 criptografado pelo backend e rejeita senha errada', async () => {
    expect((await reassemble([fx('sample_qr_encrypted.txt')], 'senha-forte-1')).payload).toEqual(payload)
    await expect(reassemble([fx('sample_qr_encrypted.txt')], 'errada-12345')).rejects.toThrow(/Senha incorreta/)
    await expect(reassemble([fx('sample_qr_encrypted.txt')])).rejects.toThrow(/informe a senha/)
  })
  it('remonta fragmentos legados MQ1 do backend fora de ordem', async () => {
    const frags: string[] = JSON.parse(fx('sample_qr_fragments.json'))
    expect(frags.length).toBeGreaterThan(1)
    expect(progressOf([frags[1]])?.have).toEqual([2])
    const r = await reassemble([...frags].reverse())
    expect(r.payload.medical?.surgeries).toHaveLength(40)
    await expect(reassemble(frags.slice(1))).rejects.toThrow(/Faltam/)
  })
  it('lê QR MQ2 gerado pelo backend (chaves curtas + raw deflate + Base43)', async () => {
    const raw = fx('sample_qr_mq2.txt')
    expect(raw.startsWith('MQ2.G.')).toBe(true)
    const r = await reassemble([raw])
    expect(r.payload).toEqual(payload)
    expect(r.warnings).toEqual([])
  })
  it('lê QR MQ2 criptografado pelo backend e rejeita senha errada', async () => {
    const raw = fx('sample_qr_mq2_encrypted.txt')
    expect(raw.startsWith('MQ2.E.')).toBe(true)
    expect((await reassemble([raw], 'senha-forte-1')).payload).toEqual(payload)
    await expect(reassemble([raw], 'errada-12345')).rejects.toThrow(/Senha incorreta/)
    await expect(reassemble([raw])).rejects.toThrow(/informe a senha/)
  })
  it('remonta fragmentos MQ2 do backend fora de ordem', async () => {
    const frags: string[] = JSON.parse(fx('sample_qr_mq2_fragments.json'))
    expect(frags.length).toBeGreaterThan(1)
    expect(frags.every((f) => f.startsWith('MQ2.G.'))).toBe(true)
    const r = await reassemble([...frags].reverse())
    expect(r.payload.medical?.surgeries).toHaveLength(40)
  })
  it('verifica assinatura Ed25519 dentro de QR MQ2 gerado pelo Python', async () => {
    const signedFx = JSON.parse(fx('sample_signed_ed25519.json')) as { public_key: string }
    const r = await reassemble([fx('sample_qr_mq2_signed.txt')], undefined, signedFx.public_key)
    expect(r.signatureStatus).toBe('verified')
  })
  it('lê QR MQ3 gerado pelo backend (zdict médico PT-BR + normalização reversível + Base43)', async () => {
    const raw = fx('sample_qr_mq3.txt')
    expect(raw.startsWith('MQ3.G.')).toBe(true)
    expect(raw.length).toBeLessThan(fx('sample_qr_mq2.txt').length)
    const r = await reassemble([raw])
    expect(r.payload).toEqual(payload)
    expect(r.warnings).toEqual([])
  })
  it('lê QR MQ3 criptografado pelo backend e rejeita senha errada', async () => {
    const raw = fx('sample_qr_mq3_encrypted.txt')
    expect(raw.startsWith('MQ3.E.')).toBe(true)
    expect((await reassemble([raw], 'senha-forte-1')).payload).toEqual(payload)
    await expect(reassemble([raw], 'errada-12345')).rejects.toThrow(/Senha incorreta/)
    await expect(reassemble([raw])).rejects.toThrow(/informe a senha/)
  })
  it('remonta fragmentos MQ3 do backend fora de ordem', async () => {
    const frags: string[] = JSON.parse(fx('sample_qr_mq3_fragments.json'))
    expect(frags.length).toBeGreaterThan(1)
    expect(frags.every((f) => f.startsWith('MQ3.G.'))).toBe(true)
    const r = await reassemble([...frags].reverse())
    expect(r.payload.medical?.surgeries).toHaveLength(40)
  })
  it('verifica assinatura Ed25519 dentro de QR MQ3 gerado pelo Python', async () => {
    const signedFx = JSON.parse(fx('sample_signed_ed25519.json')) as { public_key: string }
    const r = await reassemble([fx('sample_qr_mq3_signed.txt')], undefined, signedFx.public_key)
    expect(r.signatureStatus).toBe('verified')
  })
})

describe('ida e volta no frontend', () => {
  it('MQ3 padrão < MQ2 < MQ1 e ida e volta lossless (inclui acentos e CJK)', async () => {
    const [textV3] = await splitFragments(await encodePayload(payload))
    const [textV2] = await splitFragments(await encodePayload(payload, undefined, 2))
    const [textV1] = await splitFragments(await encodePayload(payload, undefined, 1))
    expect(textV3.startsWith('MQ3.G.')).toBe(true)
    expect(textV2.startsWith('MQ2.G.')).toBe(true)
    expect(textV1.startsWith('MQ1.G.')).toBe(true)
    expect(textV3.length).toBeLessThan(textV2.length)
    expect(textV2.length).toBeLessThan(textV1.length)
    expect((await reassemble([textV3])).payload).toEqual(payload)
    expect((await reassemble([textV2])).payload).toEqual(payload)
    expect((await reassemble([textV1])).payload).toEqual(payload)
  })
  it('criptografa e descriptografa com AES-256-GCM em MQ3, MQ2 e MQ1', async () => {
    for (const ver of [3, 2, 1] as const) {
      const [text] = await splitFragments(await encodePayload(payload, 'outra-senha-1', ver))
      expect(text.startsWith(`MQ${ver}.E.`)).toBe(true)
      expect((await reassemble([text], 'outra-senha-1')).payload).toEqual(payload)
    }
  })
  it('fragmenta payload grande e detecta corrupção', async () => {
    const big = JSON.parse(fx('sample_person_large.json'))
    const frags = await splitFragments(await encodePayload(buildPayload(big, payload.issued_at)))
    expect(frags.length).toBeGreaterThan(1)
    expect(frags.every((f) => f.length <= 900)).toBe(true)
    const bad = [frags[0].slice(0, -2) + (frags[0].endsWith('AA') ? 'BB' : 'AA'), ...frags.slice(1)]
    await expect(reassemble(bad)).rejects.toThrow(/corrompidos|inválido|DEFLATE/)
  })
  it('base64 URL-safe, Base43 alfanumérico, GZIP e Raw Deflate', () => {
    const d = Uint8Array.from({ length: 300 }, (_, i) => i % 256)
    const e = b64uEncode(d)
    expect(e).not.toMatch(/[+/=]/)
    expect(b64uDecode(e)).toEqual(d)
    expect(gunzip(gzip(d))).toEqual(d)
    expect(gzip(d)[0]).toBe(0x1f)
    expect(() => b64uDecode('a+b')).toThrow()

    const e43 = b43Encode(d)
    expect([...e43].every((c) => B43_ALPHABET.includes(c))).toBe(true)
    expect(e43).not.toMatch(/[ %]/)
    expect(b43Decode(e43)).toEqual(d)
    expect(b43Decode(b43Encode(Uint8Array.from([255])))).toEqual(Uint8Array.from([255]))
    expect(() => b43Decode('A')).toThrow()
    expect(() => b43Decode(':::')).toThrow()
    expect(() => b43Decode('abc')).toThrow()
    expect(rawInflate(rawDeflate(d))).toEqual(d)
  })
  it('valida versões e rejeita QR de terceiros', async () => {
    expect(validatePayload({ ...payload, version: 2, extra: 1 }).warnings).toHaveLength(1)
    expect(() => validatePayload({ ...payload, type: 'x' })).toThrow()
    await expect(reassemble(['https://exemplo.com'])).rejects.toThrow(/não é uma identificação/)
    await expect(reassemble(['MQ9.G.abcdef.1.1.xx'])).rejects.toThrow(/não suportada/)
  })
  it('bloqueia GZIP e Deflate bomb acima de MAX_DECOMPRESSED_BYTES', () => {
    const big = new Uint8Array(2_100_000) // zeros comprimem para poucos KB
    const gz = gzip(big)
    expect(gz.length).toBeLessThan(10_000)
    expect(() => gunzip(gz)).toThrow(/excede o limite/)
    const df = rawDeflate(big)
    expect(df.length).toBeLessThan(10_000)
    expect(() => rawInflate(df)).toThrow(/excede o limite/)
  })
  it('aceita envelope dentro de URL #MQ2 e #MQ2 direto', async () => {
    const [qr] = await splitFragments(await encodePayload(payload), 900)
    const fromUrl = await reassemble([`https://medqr.exemplo.com/ler#${qr}`])
    const fromHash = await reassemble([`#${qr}`])
    expect(fromUrl.payload).toEqual(payload)
    expect(fromHash.payload).toEqual(payload)
  })
  it('verifica assinatura Ed25519 gerada pelo Python (paridade cross-language)', async () => {
    const signedFx = JSON.parse(fx('sample_signed_ed25519.json')) as {
      public_key: string
      payload: Record<string, unknown>
      tampered_payload: Record<string, unknown>
    }
    expect(await verifyPayloadSignature(signedFx.payload, signedFx.public_key)).toBe('verified')
    expect(await verifyPayloadSignature(signedFx.tampered_payload, signedFx.public_key)).toBe('invalid')
    expect(await verifyPayloadSignature(payload as unknown as Record<string, unknown>, signedFx.public_key)).toBe('unsigned')
  })

  it('reconstrói PersonData editável a partir de um payload decodificado (ida e volta)', () => {
    const restored = payloadToPersonData(payload)
    expect(restored.personal.full_name).toBe(payload.person.name)
    expect(restored.medical.blood_type).toBe('O')
    expect(restored.medical.rh_factor).toBe('+')
    expect(restored.medical.drug_allergies).toEqual(payload.medical?.drug_allergies ?? [])
    expect(buildPayload(restored, payload.issued_at)).toEqual(payload)

    const abNeg = payloadToPersonData({
      version: 1,
      type: 'medical_id',
      person: {
        name: 'Ana Teste',
        blood_type: 'AB-',
        health_plan: 'Unimed',
        health_plan_card: '0012-3456',
        sus_card: '7000 0123 4567 890',
      },
      medical: {
        ongoing_treatments: ['Quimioterapia'],
        implants: ['Marca-passo'],
      },
    })
    expect(abNeg.medical.blood_type).toBe('AB')
    expect(abNeg.medical.rh_factor).toBe('-')
    expect(abNeg.personal.health_plan).toBe('Unimed')
    expect(abNeg.personal.health_plan_card).toBe('0012-3456')
    expect(abNeg.personal.sus_card).toBe('7000 0123 4567 890')
    expect(abNeg.medical.ongoing_treatments).toEqual(['Quimioterapia'])
    expect(abNeg.medical.implants).toEqual(['Marca-passo'])
    const rebuilt = buildPayload(abNeg, '2026-12-08')
    expect(rebuilt.person.health_plan).toBe('Unimed')
    expect(rebuilt.person.sus_card).toBe('7000 0123 4567 890')
    expect(rebuilt.medical?.implants).toEqual(['Marca-passo'])
    expect(rebuilt.medical?.ongoing_treatments).toEqual(['Quimioterapia'])
  })

  it('gera e decodifica QR com URL do leitor (#MQ3) para abertura direta pela câmera', async () => {
    const enc = await encodePayload(payload)
    const readerUrl = 'https://medqr.isolutionstech.com.br/ler'
    const frags = await splitFragments(enc, 900, readerUrl)
    expect(frags).toHaveLength(1)
    expect(frags[0].startsWith(`${readerUrl}#MQ3.G.`)).toBe(true)
    const decoded = await reassemble(frags)
    expect(decoded.payload).toEqual(payload)
  })
})
