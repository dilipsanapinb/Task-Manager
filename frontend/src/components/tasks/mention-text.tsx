import { Fragment } from 'react';

const MENTION_PATTERN = /@\w+/g;

/** Highlights "@word" tokens in plain comment text — matches the backend's mention parsing convention (@FirstName or @FullNameNoSpaces). */
export function MentionText({ text }: { text: string }) {
  const parts = text.split(MENTION_PATTERN);
  const mentions = text.match(MENTION_PATTERN) ?? [];

  return (
    <>
      {parts.map((part, i) => (
        <Fragment key={i}>
          {part}
          {mentions[i] && (
            <span className="font-medium text-violet-700">{mentions[i]}</span>
          )}
        </Fragment>
      ))}
    </>
  );
}
