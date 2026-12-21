import React, { useEffect, useState } from 'react';

type Props = Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'>;

// Числовое поле, которое не держит «0»: если сумма 0 — поле пустое (с серым нулём-подсказкой),
// стирать ноль не нужно, можно сразу печатать. Подставляется вместо <input type="number">.
export const NumInput: React.FC<Props> = ({ value, onChange, placeholder, ...rest }) => {
  const toText = (v: unknown) => (v === undefined || v === null || v === '' || Number(v) === 0 ? '' : String(v));
  const [text, setText] = useState<string>(toText(value));

  useEffect(() => {
    // внешнее значение сменилось (другой проект, сброс формы) — обновляем текст; набор вручную не трогаем
    if (value !== undefined && (Number(text) || 0) !== (Number(value) || 0)) setText(toText(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  if (value === undefined) return <input type="number" onChange={onChange} placeholder={placeholder ?? '0'} {...rest} />;

  return (
    <input
      type="number"
      {...rest}
      value={text}
      placeholder={placeholder ?? '0'}
      onChange={(e) => {
        setText(e.target.value);
        onChange?.(e);
      }}
    />
  );
};
