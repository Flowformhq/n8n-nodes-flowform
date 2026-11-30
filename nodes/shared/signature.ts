import { createHmac, timingSafeEqual } from 'crypto';

export const SIGNATURE_TOLERANCE_SECONDS = 300;

export function verifyFlowFormSignature(
	header: string | undefined,
	rawBody: string | Buffer,
	secret: string,
	nowSeconds: number = Math.floor(Date.now() / 1000),
): boolean {
	if (!header || !secret) return false;

	const parts = new Map<string, string>();
	for (const piece of header.split(',')) {
		const [key, ...rest] = piece.trim().split('=');
		if (key && rest.length) parts.set(key, rest.join('='));
	}

	const timestamp = Number(parts.get('t'));
	const signature = parts.get('v1');
	if (!Number.isInteger(timestamp) || !signature || !/^[0-9a-f]{64}$/i.test(signature)) return false;
	if (Math.abs(nowSeconds - timestamp) > SIGNATURE_TOLERANCE_SECONDS) return false;

	const expected = createHmac('sha256', secret).update(`${timestamp}.`).update(rawBody).digest('hex');
	return timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(signature.toLowerCase(), 'hex'));
}
