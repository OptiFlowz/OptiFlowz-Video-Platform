import { CheckSVG, CloseSVG, UserSVG } from '~/constants';
import { useI18n } from '~/i18n';
import { styles } from './shared';
import type { ManagedAttempt, ResultUser } from './quizResultsModel';
import css from './quizResults.module.css';

export function ParticipantAvatar({ user, outcome }: { user: ResultUser; outcome: boolean | null }) {
  return <span className={css.avatar} data-outcome={outcome == null ? undefined : outcome ? 'passed' : 'failed'} aria-hidden="true">{user.image_url && <img key={user.image_url} src={user.image_url} alt="" loading="lazy" onError={event => { event.currentTarget.style.display = 'none'; }} />}{UserSVG}</span>;
}

export function OutcomeLabel({ passed }: { passed: boolean | null }) {
  const { t } = useI18n();
  return <span className={css.outcome} data-outcome={passed == null ? undefined : passed ? 'passed' : 'failed'}>
    {passed == null ? null : passed ? CheckSVG : CloseSVG}{t(passed == null ? 'quizNotChecked' : passed ? 'quizPassedLabel' : 'quizNotPassedLabel')}
  </span>;
}

export function AttemptFacts({ attempt, date }: { attempt: ManagedAttempt; date: (value: string | null) => string }) {
  const { t, locale } = useI18n();
  const number = (value: number | null) => value == null ? '—' : value.toLocaleString(locale, { maximumFractionDigits: 2 });
  return <dl className={css.facts}>
    <div><dt>{t('quizStartedAt')}</dt><dd>{date(attempt.started_at)}</dd></div>
    <div><dt>{t('quizFinishedAt')}</dt><dd>{date(attempt.finished_at)}</dd></div>
    <div><dt>{t('quizPoints')}</dt><dd>{number(attempt.earned_points)} / {number(attempt.max_points)}</dd></div>
    <div><dt>{t('quizResultScore')}</dt><dd>{attempt.score_percentage == null ? '—' : `${number(attempt.score_percentage)}%`}</dd></div>
    <div><dt>{t('quizResults')}</dt><dd className={attempt.passed === true ? styles.success : attempt.passed === false ? styles.error : undefined}>{attempt.passed == null ? '—' : t(attempt.passed ? 'quizPassedLabel' : 'quizNotPassedLabel')}</dd></div>
  </dl>;
}
