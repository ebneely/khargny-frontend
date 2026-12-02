import { describe, expect, it } from 'vitest';
import { contactBody } from './api-client';

const f = { name: '', reach: '', topic: 'other' as const, message: 'A real message.', lang: 'en' as const, website: '' };
describe('contactBody (POST /v1/contact refuses unknown keys)', () => {
  it('sends an email as email and nothing extra', () => {
    expect(contactBody({ ...f, reach: ' me@example.com ' })).toEqual({ body: { email: 'me@example.com', topic: 'other', message: 'A real message.', lang: 'en', website: '' } });
  });
  it('sends a phone as phone, Arabic digits as 0-9, and the name when given', () => {
    expect(contactBody({ ...f, name: ' Mona ', reach: '٠١٠ 1234 5678' })).toEqual({ body: { name: 'Mona', phone: '010 1234 5678', topic: 'other', message: 'A real message.', lang: 'en', website: '' } });
  });
  it('asks for a way to reply before anything else', () => {
    expect(contactBody(f)).toEqual({ error: 'reach' });
    expect(contactBody({ ...f, reach: 'call me' })).toEqual({ error: 'reach' });
  });
  it('asks for 10 to 2000 characters of message', () => {
    expect(contactBody({ ...f, reach: 'me@example.com', message: ' short ' })).toEqual({ error: 'message' });
    expect(contactBody({ ...f, reach: 'me@example.com', message: 'x'.repeat(2001) })).toEqual({ error: 'message' });
  });
  it('passes the honeypot through as typed', () => {
    expect(contactBody({ ...f, reach: 'me@example.com', website: 'http://spam' })).toMatchObject({ body: { website: 'http://spam' } });
  });
});
