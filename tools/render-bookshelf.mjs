// Cover-inspired palettes refer to common print editions; the artwork here is original typography.
const books = [
  { id: 'selfish-gene', title: 'The Selfish Gene', author: 'Richard Dawkins', status: 'completed', color: '#252521', ink: '#f9f2df', accent: '#eeac41', width: 58, height: 213 },
  { id: 'blind-watchmaker', title: 'The Blind Watchmaker', author: 'Richard Dawkins', status: 'completed', color: '#1d302a', ink: '#f0f5de', accent: '#8bbd48', width: 65, height: 223 },
  { id: 'black-swan', title: 'The Black Swan', author: 'Nassim Nicholas Taleb', status: 'completed', color: '#e9e6d9', ink: '#202522', accent: '#383b39', width: 61, height: 211 },
  { id: 'everything-store', title: 'The Everything Store', author: 'Brad Stone', status: 'completed', color: '#c29a66', ink: '#24231e', accent: '#db6228', width: 64, height: 216 },
  { id: 'mom-test', title: 'The Mom Test', author: 'Rob Fitzpatrick', status: 'completed', color: '#bc2060', ink: '#fff9ef', accent: '#f4c4a5', width: 48, height: 187 },
  { id: 'design-everyday-things', title: 'The Design of Everyday Things', author: 'Don Norman', status: 'reading', color: '#e5b931', ink: '#292820', accent: '#b93530', width: 68, height: 228 },
  { id: 'game-frame', title: 'Game Frame', author: 'Aaron Dignan', status: 'reading', color: '#203759', ink: '#f4f3ea', accent: '#79b8e0', width: 55, height: 203 },
  { id: 'escaping-build-trap', title: 'Escaping the Build Trap', author: 'Melissa Perri', status: 'reading', color: '#276ca2', ink: '#f3f6f6', accent: '#123e64', width: 59, height: 218 },
];

const statuses = [
  { id: 'reading', label: 'Currently reading' },
  { id: 'completed', label: 'Completed' },
];

const statusLabel = book => statuses.find(status => status.id === book.status).label;
const bookStyle = book => `--book-color:${book.color};--book-ink:${book.ink};--book-accent:${book.accent}`;
const selectedBook = books.find(book => book.status === 'reading') ?? books[0];

export function renderBookshelf(escape) {
  const spine = book => `<button type="button" class="daybreak-book"
      data-book="${escape(book.id)}" data-title="${escape(book.title)}" data-author="${escape(book.author)}"
      data-status="${escape(statusLabel(book))}" data-color="${book.color}" data-ink="${book.ink}" data-accent="${book.accent}"
      aria-label="${escape(book.title)}, ${escape(book.author)}, ${escape(statusLabel(book))}"
      aria-pressed="${book.id === selectedBook.id}" style="${bookStyle(book)};--book-width:${book.width}px;--book-height:${book.height}px">
      <span class="daybreak-book-title">${escape(book.title)}</span><span class="daybreak-book-author" aria-hidden="true">${escape(book.author)}</span>
    </button>`;
  const groups = statuses.map(status => {
    const items = books.filter(book => book.status === status.id);
    const active = items.includes(selectedBook);
    return `<section class="daybreak-shelf-group" aria-labelledby="shelf-${status.id}">
      <header class="daybreak-shelf-label"><h2 id="shelf-${status.id}">${status.label}</h2><span>${items.length} books</span></header>
      <div class="daybreak-shelf" role="group" aria-label="${status.label} books">${items.map(spine).join('')}</div>
      <p class="daybreak-shelf-selection" data-shelf-selection aria-hidden="true"${active ? ' data-active' : ''}>
        <span data-shelf-selection-title>${active ? escape(selectedBook.title) : ''}</span>
        <span data-shelf-selection-author>${active ? escape(selectedBook.author) : ''}</span>
      </p>
    </section>`;
  }).join('');
  return `<section class="daybreak-bookshelf bound" id="bookshelf" aria-labelledby="bookshelf-title">
    <header class="daybreak-bookshelf-heading">
      <div><h1 id="bookshelf-title" class="flush">Bookshelf</h1></div>
      <span class="daybreak-library-count">${books.length} books</span>
    </header>
    <div class="daybreak-library" data-bookshelf>
      <div class="daybreak-library-shelves">
        ${groups}
      </div>
      <div class="daybreak-bookshelf-controls">
        <p>Select a book or use the arrow keys.</p>
        <label class="daybreak-book-sound"><input type="checkbox" checked data-book-sound> Sound</label>
      </div>
      <aside class="daybreak-book-detail" aria-label="Selected book">
        <div class="daybreak-book-display">
          <div class="daybreak-cover" data-book-cover data-cover-id="${selectedBook.id}" style="${bookStyle(selectedBook)}" aria-hidden="true">
            <span class="daybreak-cover-author" data-cover-author>${escape(selectedBook.author)}</span>
            <span class="daybreak-cover-title" data-cover-title>${escape(selectedBook.title)}</span>
            <span class="daybreak-cover-motif"></span>
          </div>
        </div>
        <div class="daybreak-book-information" data-book-caption aria-live="polite">
          <span class="daybreak-book-status" data-caption-status>${statusLabel(selectedBook)}</span>
          <h2 data-caption-title>${escape(selectedBook.title)}</h2>
          <p data-caption-author>${escape(selectedBook.author)}</p>
        </div>
      </aside>
    </div>
  </section>`;
}
