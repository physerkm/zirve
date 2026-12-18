import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import type { LessonProblem } from '@/lib/types';
import { LessonPractice } from './LessonPractice';

const problems: LessonProblem[] = [
  { slug: 'iki-sayinin-toplami', number: 1, title: 'İki Sayının Toplamı', difficulty: 'easy', status: 'solved' },
  { slug: 'anagramlari-grupla', number: 4, title: 'Anagramları Grupla', difficulty: 'medium', status: 'attempted' },
  { slug: 'en-uzun-ardisik-dizi', number: 41, title: 'En Uzun Ardışık Dizi', difficulty: 'medium' },
];

function renderPractice(signedIn: boolean, list = problems) {
  return render(
    <MemoryRouter>
      <LessonPractice problems={list} signedIn={signedIn} />
    </MemoryRouter>,
  );
}

describe('LessonPractice', () => {
  it('links every suggested problem in the given order', () => {
    renderPractice(false);

    const section = screen.getByRole('region', { name: 'Bu dersle pratik yapın' });
    const links = within(section).getAllByRole('link');
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/problems/iki-sayinin-toplami',
      '/problems/anagramlari-grupla',
      '/problems/en-uzun-ardisik-dizi',
    ]);
    expect(links[0]).toHaveTextContent('1. İki Sayının Toplamı');
  });

  it('shows progress only to signed-in users', () => {
    const { unmount } = renderPractice(false);
    expect(screen.queryByText(/çözdünüz/)).not.toBeInTheDocument();
    expect(screen.queryByRole('img', { name: 'Çözüldü' })).not.toBeInTheDocument();
    unmount();

    renderPractice(true);
    expect(screen.getByText('3 problemden 1 tanesini çözdünüz')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Çözüldü' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Denendi' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Çözülmedi' })).toBeInTheDocument();
  });

  it('renders nothing for a lesson without problems', () => {
    const { container } = renderPractice(true, []);
    expect(container).toBeEmptyDOMElement();
  });
});
