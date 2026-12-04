'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useQueryClient } from '@tanstack/react-query';
import { MessageCircle, Star } from 'lucide-react';
import { useI18n } from '@/i18n/LocaleProvider';
import { tripsRequest, useErrorText, type Booking } from '@/lib/trips/api';
import { TripsShell, useCustomer, useTripText } from '@/components/trips/TripsUi';
import { LoadingSkeleton } from '@/components/explorer/LoadingSkeleton';
import s from '@/components/trips/Trips.module.css';

export default function MyTripsPage() {
  const { t } = useI18n();
  const { href } = useTripText();
  const me = useCustomer();
  if (!me.data?.profile)
    return (
      <TripsShell active="mine">
        <LoadingSkeleton count={2} />
      </TripsShell>
    );
  const bookings = [...me.data.bookings].sort((a, b) =>
    a.status === b.status ? b.createdAt.localeCompare(a.createdAt) : a.status === 'booked' ? -1 : 1,
  );
  return (
    <TripsShell active="mine">
      <h1 className={s.h1}>{t('tripsMe.title')}</h1>
      {!bookings.length ? (
        <div className={s.empty}>
          <p>{t('tripsMe.empty')}</p>
          <Link href={href('/trips')} className={s.primary}>
            {t('tripsMe.browse')}
          </Link>
        </div>
      ) : (
        <div className={s.stack} style={{ marginBlockStart: 'var(--space-5)' }}>
          {bookings.map((booking) => (
            <BookingCard key={booking.id} booking={booking} />
          ))}
        </div>
      )}
    </TripsShell>
  );
}

function BookingCard({ booking }: { booking: Booking }) {
  const { t } = useI18n();
  const { href, title, longDate, price, number } = useTripText();
  const errorText = useErrorText();
  const queries = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState('');
  const cancel = async () => {
    try {
      await tripsRequest('POST', `/customer/bookings/${booking.id}/cancel`);
      await queries.invalidateQueries({ queryKey: ['trips'] });
    } catch (failure) {
      setError(errorText(failure, t));
    }
    setConfirming(false);
  };
  const live = booking.status === 'booked';
  return (
    <article className={`${s.panel} ${s.form}`} data-booking={booking.id} aria-label={title(booking.trip)}>
      <div className={s.bookingHead}>
        <div style={{ display: 'grid', gap: 4, minWidth: 0 }}>
          <Link
            href={href(`/trips/${booking.trip.id}`)}
            style={{ fontWeight: 700, fontSize: 'var(--text-lg)', color: 'inherit' }}
          >
            {title(booking.trip)}
          </Link>
          <span className={s.muted}>
            {booking.trip.destination} · {longDate(booking.trip.startsAt)}
          </span>
          <span className={s.muted}>
            {booking.agency.name} · {t('tripsMe.seats', { count: number(booking.seats) })} ·{' '}
            {price(booking.trip.priceEgp * booking.seats)}
          </span>
        </div>
        <span className={s.status} data-status={booking.status}>
          {t(live ? 'tripsMe.booked' : 'tripsMe.cancelled')}
        </span>
      </div>
      {error && (
        <p className={s.error} role="alert">
          {error}
        </p>
      )}
      {live && (
        <div className={s.row}>
          {/* row 16: the booking's messages are its trip's chat thread, opened over the Marketplace Chat sub-tab */}
          <Link
            className={`${s.secondary} ${s.small}`}
            href={`${href('/marketplace')}?tab=chat&open=${encodeURIComponent(booking.trip.id)}`}
            data-act="booking-messages"
          >
            <MessageCircle size={16} aria-hidden="true" />
            {t('tripsMe.messages')}
          </Link>
          {!confirming ? (
            <button type="button" className={`${s.danger} ${s.small}`} onClick={() => setConfirming(true)}>
              {t('tripsMe.cancel')}
            </button>
          ) : (
            <span className={s.row} role="group" aria-label={t('tripsMe.cancelConfirm')}>
              <span>{t('tripsMe.cancelConfirm')}</span>
              <button type="button" className={`${s.danger} ${s.small}`} onClick={() => void cancel()}>
                {t('tripsMe.cancelYes')}
              </button>
              <button type="button" className={`${s.secondary} ${s.small}`} onClick={() => setConfirming(false)}>
                {t('tripsMe.cancelNo')}
              </button>
            </span>
          )}
        </div>
      )}
      {live && <RateBox booking={booking} />}
    </article>
  );
}

function RateBox({ booking }: { booking: Booking }) {
  const { t } = useI18n();
  const { date } = useTripText();
  const errorText = useErrorText();
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState('');
  const [state, setState] = useState<{ done?: boolean; error?: string }>({});
  if (new Date(booking.trip.startsAt) > new Date())
    return (
      <p className={s.note}>
        <Star size={16} aria-hidden="true" />
        {t('tripsMe.rateAfter', { date: date(booking.trip.startsAt) })}
      </p>
    );
  if (state.done)
    return (
      <p className={s.success} role="status">
        {t('tripsMe.rated')}
      </p>
    );
  return (
    <form
      className={s.form}
      onSubmit={async (event) => {
        event.preventDefault();
        try {
          await tripsRequest('POST', `/customer/bookings/${booking.id}/rating`, {
            stars,
            ...(comment.trim() ? { comment } : {}),
          });
          setState({ done: true });
        } catch (failure) {
          setState({ error: errorText(failure, t) });
        }
      }}
    >
      <strong>{t('tripsMe.rate')}</strong>
      <span className={s.starPick} role="radiogroup" aria-label={t('tripsMe.rate')}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={n === stars}
            aria-label={t('tripsMe.stars', { count: n })}
            onClick={() => setStars(n)}
          >
            <Star size={28} aria-hidden="true" fill={n <= stars ? 'currentColor' : 'none'} />
          </button>
        ))}
      </span>
      <textarea
        className={s.textarea}
        value={comment}
        onChange={(e) => setComment(e.target.value)}
        placeholder={t('tripsMe.commentPlaceholder')}
        aria-label={t('tripsMe.commentPlaceholder')}
        maxLength={1000}
      />
      {state.error && (
        <p className={s.error} role="alert">
          {state.error}
        </p>
      )}
      <button type="submit" className={`${s.primary} ${s.small}`} disabled={!stars}>
        {t('tripsMe.rateSend')}
      </button>
    </form>
  );
}
