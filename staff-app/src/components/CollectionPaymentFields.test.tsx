import React, { useRef } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';

vi.mock('react-native', () => ({
  Keyboard: { dismiss: vi.fn() }, StyleSheet: { create: (s: any) => s },
  View: ({ children }: any) => <div>{children}</div>, Text: ({ children }: any) => <span>{children}</span>,
  TextInput: ({ accessibilityLabel, value, onChangeText, onFocus, editable }: any) => <input aria-label={accessibilityLabel} value={value} onChange={e => onChangeText(e.target.value)} onFocus={onFocus} disabled={!editable} />,
  Pressable: ({ children, onPress, disabled }: any) => <button onClick={onPress} disabled={disabled}>{children}</button>,
}));
import CollectionPaymentFields, { type PaymentFieldsRef } from './CollectionPaymentFields';

it('typing money and payment method never rerenders the handover parent; save reads the latest amount', () => {
  let renders = 0;
  let fields: PaymentFieldsRef | null = null;
  const receipt = vi.fn();
  function Handover() {
    renders++;
    const ref = useRef<PaymentFieldsRef>(null);
    return <CollectionPaymentFields ref={ref} locked busy={false} onFocus={() => {}} onRecord={() => { fields = ref.current; receipt(ref.current?.read()); }} />;
  }
  render(<Handover />);
  const baseline = renders;
  const input = screen.getByLabelText('Amount received');
  for (const amount of ['5','50','500','.','500.25']) fireEvent.change(input, {target:{value:amount}});
  fireEvent.change(screen.getByLabelText('Payment method'), {target:{value:'Cash'}});
  expect(renders).toBe(baseline);
  fireEvent.click(screen.getByRole('button',{name:'Record payment'}));
  expect(receipt).toHaveBeenCalledTimes(1);
  expect(receipt).toHaveBeenCalledWith({amount:'500.25',method:'Cash'});
  act(() => fields?.clear());
  expect(input).toHaveValue('');
  expect(screen.getByRole('button',{name:'Record payment'})).toBeDisabled();
});

it('cannot submit invalid or empty amounts or submit while synchronization is busy', () => {
  const submit=vi.fn();
  const {rerender}=render(<CollectionPaymentFields locked busy={false} onFocus={() => {}} onRecord={submit} />);
  for (const value of ['', '0', '-5', '.', 'NaN']) {
    fireEvent.change(screen.getByLabelText('Amount received'), {target:{value}});
    expect(screen.getByRole('button',{name:'Record payment'})).toBeDisabled();
  }
  fireEvent.change(screen.getByLabelText('Amount received'), {target:{value:'50'}});
  rerender(<CollectionPaymentFields locked busy onFocus={() => {}} onRecord={submit} />);
  expect(screen.getByLabelText('Amount received')).toBeDisabled();
  expect(screen.getByRole('button',{name:'Saving payment…'})).toBeDisabled();
  expect(submit).not.toHaveBeenCalled();
});
