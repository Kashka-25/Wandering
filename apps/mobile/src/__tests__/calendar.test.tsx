import { fireEvent, render, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { addMonths, dayName, monthGrid, parseDay, parseTime, shortDayName } from '@/ui/calendar';
import { DateField, TimeField } from '@/ui/DateField';

describe('calendar maths', () => {
  it('reads only real days', () => {
    expect(parseDay('2027-05-01')).toEqual({ year: 2027, month: 5, day: 1 });
    expect(parseDay('2027-02-29')).toBeNull(); // not a leap year
    expect(parseDay('2028-02-29')).toEqual({ year: 2028, month: 2, day: 29 });
    expect(parseDay('1/5/2027')).toBeNull();
    expect(parseDay('')).toBeNull();
  });

  it('lays out a month Monday first', () => {
    // 1 May 2027 is a Saturday: five blanks, then 31 days.
    const g = monthGrid(2027, 5);
    expect(g.slice(0, 6)).toEqual([null, null, null, null, null, 1]);
    expect(g.filter((x) => x !== null)).toHaveLength(31);
  });

  it('names days and moves between months and years', () => {
    expect(dayName({ year: 2027, month: 5, day: 1 })).toBe('Saturday 1 May 2027');
    expect(shortDayName({ year: 2027, month: 5, day: 1 })).toBe('1 May 2027');
    expect(addMonths(2027, 12, 1)).toEqual({ year: 2028, month: 1 });
    expect(addMonths(2027, 1, -1)).toEqual({ year: 2026, month: 12 });
    expect(addMonths(2027, 5, -12)).toEqual({ year: 2026, month: 5 });
    expect(parseTime('7:05')).toEqual({ hour: 7, minute: 5 });
    expect(parseTime('24:00')).toBeNull();
  });
});

function Trip() {
  const [start, setStart] = useState('2027-05-01');
  const [end, setEnd] = useState('');
  const [time, setTime] = useState('07:42');
  return (
    <>
      <DateField label="Start" value={start} onChange={setStart} optional />
      <DateField label="End" value={end} onChange={setEnd} optional min={start} />
      <TimeField label="Time" value={time} onChange={setTime} />
    </>
  );
}

describe('DateField and TimeField', () => {
  it('chooses a day on the calendar, never before the start', async () => {
    await render(<Trip />);
    expect(screen.getByRole('button', { name: 'Start: 1 May 2027' })).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'End: not set' }));
    // The calendar opens on the start's month; days before it can't be picked.
    expect(screen.getByText('May 2027')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Previous month' }));
    expect(
      screen.getByRole('button', { name: 'Friday 30 April 2027' }).props.accessibilityState,
    ).toMatchObject({ disabled: true });
    await fireEvent.press(screen.getByRole('button', { name: 'Next month' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Next month' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Monday 14 June 2027' }));
    expect(screen.getByRole('button', { name: 'End: 14 Jun 2027' })).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Start: 1 May 2027' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Clear' }));
    expect(screen.getByRole('button', { name: 'Start: not set' })).toBeTruthy();
  });

  it('chooses a time by hour and minutes, keeping an exact minute', async () => {
    await render(<Trip />);
    await fireEvent.press(screen.getByRole('button', { name: 'Time: 07:42' }));
    expect(
      screen.getByRole('radio', { name: '42 minutes' }).props.accessibilityState,
    ).toMatchObject({
      checked: true,
    });
    await fireEvent.press(screen.getByRole('radio', { name: '18 hours' }));
    await fireEvent.press(screen.getByRole('radio', { name: '30 minutes' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Done' }));
    expect(screen.getByRole('button', { name: 'Time: 18:30' })).toBeTruthy();
  });
});
