import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Markdown } from './Markdown';

describe('Markdown', () => {
  it('keeps heading levels by default', () => {
    render(<Markdown>{'## Bölüm\n\n### Alt bölüm'}</Markdown>);

    expect(screen.getByRole('heading', { level: 2, name: 'Bölüm' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'Alt bölüm' })).toBeInTheDocument();
  });

  it('promotes headings with headingShift but never above h2', () => {
    render(<Markdown headingShift={1}>{'# Başlık\n\n### Örnek 1\n\n#### Not'}</Markdown>);

    expect(screen.getByRole('heading', { level: 2, name: 'Başlık' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Örnek 1' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'Not' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 1 })).not.toBeInTheDocument();
  });

  it('renders the empty corner of a comparison table as a data cell, not a nameless header', () => {
    const { container } = render(<Markdown>{'| | TCP | UDP |\n|---|---|---|\n| Bağlantı | Var | Yok |'}</Markdown>);

    expect(screen.getAllByRole('columnheader').map((header) => header.textContent)).toEqual(['TCP', 'UDP']);
    expect(container.querySelector('thead td')).toBeInTheDocument();
  });

  it('does not make a code block a tab stop when nothing overflows', () => {
    const { container } = render(<Markdown>{'```text\nkısa\n```'}</Markdown>);

    expect(container.querySelector('pre')).not.toHaveAttribute('tabindex');
  });
});
