import type { ReactNode } from 'react';

export function PrimaryButton(props: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  const { className, ...rest } = props;
  return <button type="button" className={`btn btn-primary ${className ?? ''}`} {...rest} />;
}

export function SecondaryButton(props: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  const { className, ...rest } = props;
  return <button type="button" className={`btn btn-secondary ${className ?? ''}`} {...rest} />;
}

export function GhostButton(props: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  const { className, ...rest } = props;
  return <button type="button" className={`btn btn-ghost ${className ?? ''}`} {...rest} />;
}

export function Banner({
  kind,
  children,
}: {
  kind: 'info' | 'warn' | 'preview' | 'danger';
  children: ReactNode;
}) {
  return <div className={`banner ${kind}`}>{children}</div>;
}

export function ExampleFlag() {
  return <span className="example-flag">这是举例，以后可能会换。</span>;
}
