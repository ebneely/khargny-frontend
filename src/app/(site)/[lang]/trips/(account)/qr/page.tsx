'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { renderSVG } from 'uqr';
import { CheckCircle2, Info } from 'lucide-react';
import { useI18n } from '@/i18n/LocaleProvider';
import { useKhargnyId } from '@/components/k/account';
import { AnswerButtons, rewardAgency } from '@/components/trips/Rewards';
import { TripsShell, useCustomer, useTripText } from '@/components/trips/TripsUi';
import s from '@/components/trips/Trips.module.css';

export default function QrPage() {
  const { t } = useI18n();
  const { href, number } = useTripText();
  const me = useCustomer(3000); // the organizer's "Cash given" shows up here within 3 s
  // Row 204: the code is the person's own 5argny ID (the same one as in Account), no longer a rotating token.
  const k = useKhargnyId(me.token);
  const svg = useMemo(() => (k.data ? renderSVG(`5argny:${k.data.id}`, { border: 2, ecc: 'M' }) : ''), [k.data]);

  // The question stays open for the reward the visitor is answering, even after `me` moves on.
  const [answered, setAnswered] = useState<{ id: string; received: boolean; agency: string } | null>(null);
  const pending = me.data?.rewards.find((reward) => reward.status === 'cash_given');

  if (!me.data?.profile)
    return (
      <TripsShell active="cash">
        <p className={s.empty}>…</p>
      </TripsShell>
    );
  const agencyOf = (reward: NonNullable<typeof pending>) => rewardAgency(reward, me.data!, t('tripsCash.anyOrganizer'));

  return (
    <TripsShell active="cash">
      <div className={s.qrScreen}>
        <h1 className={s.h1} style={{ margin: 0 }}>
          {t('tripsQr.title')}
        </h1>
        <p className={s.lead}>{t('tripsQr.hint')}</p>
        <div
          className={s.qrBox}
          role="img"
          aria-label={t('tripsQr.title')}
          data-qr-token={k.data ? `5argny:${k.data.id}` : undefined}
          dangerouslySetInnerHTML={{ __html: svg }}
        />
        {k.data && (
          <b dir="ltr" data-code style={{ textAlign: 'center', fontSize: 22, letterSpacing: '0.06em', fontVariantNumeric: 'tabular-nums' }}>
            {k.data.code}
          </b>
        )}
        <Link href={href('/trips/cash')} className={`${s.secondary} ${s.small}`}>
          {t('tripsQr.back')}
        </Link>
      </div>

      {(pending || answered) && (
        <div className={s.scrim}>
          <div className={s.sheet} role="dialog" aria-modal="true" aria-labelledby="cash-question">
            {answered ? (
              <>
                {answered.received ? (
                  <CheckCircle2 size={48} style={{ margin: '0 auto', color: 'var(--success)' }} aria-hidden="true" />
                ) : (
                  <Info size={48} style={{ margin: '0 auto', color: 'var(--warning)' }} aria-hidden="true" />
                )}
                <h2 className={s.h2} id="cash-question" style={{ margin: 0 }}>
                  {t(answered.received ? 'tripsQr.confirmed' : 'tripsQr.disputed', { agency: answered.agency })}
                </h2>
                <button type="button" className={`${s.primary} ${s.wide}`} onClick={() => setAnswered(null)} autoFocus>
                  {t('tripsQr.done')}
                </button>
              </>
            ) : (
              pending && (
                <>
                  <h2 className={s.h2} id="cash-question" style={{ margin: 0 }}>
                    {t('tripsQr.question', { amount: number(pending.amountEgp), agency: agencyOf(pending) })}
                  </h2>
                  <AnswerButtons
                    reward={pending}
                    agency={agencyOf(pending)}
                    onAnswered={(received) => setAnswered({ id: pending.id, received, agency: agencyOf(pending) })}
                  />
                </>
              )
            )}
          </div>
        </div>
      )}
    </TripsShell>
  );
}
