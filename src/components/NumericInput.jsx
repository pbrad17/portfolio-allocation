import { useRef, useState } from 'react';
import { parseAmount } from '../utils/formatting';

// Made once: building a formatter for each field is slow in a large account
const TWO_DECIMALS = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function formatWithCommas(value) {
  if (value === 0 || value === '' || value == null) return '';
  const num = typeof value === 'string' ? parseFloat(value) : value;
  if (isNaN(num)) return '';
  return TWO_DECIMALS.format(num);
}

export default function NumericInput({ value, onChange, className, placeholder, label }) {
  const [editing, setEditing] = useState(false);
  const [raw, setRaw] = useState('');
  const inputRef = useRef(null);

  const handleFocus = () => {
    setEditing(true);
    setRaw(value ? String(value) : '');
  };

  const handleChange = (e) => {
    setRaw(e.target.value);
  };

  const handleBlur = () => {
    setEditing(false);
    const parsed = parseAmount(raw);
    if (parsed != null) onChange(parsed); // unreadable text leaves the old value
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter') inputRef.current?.blur();
  };

  return (
    <input
      ref={inputRef}
      type="text"
      inputMode="decimal"
      value={editing ? raw : formatWithCommas(value)}
      onFocus={handleFocus}
      onChange={handleChange}
      onBlur={handleBlur}
      onKeyDown={handleKeyDown}
      className={className}
      placeholder={placeholder}
      aria-label={label}
    />
  );
}
