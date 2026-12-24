// Calls every Gmail, Drive and Calendar tool once on each server and records the requests
// it sent to Google. Google refuses the made-up token, so nothing is read or changed; what
// is compared is the method, URL, query and body of each request.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { seedHome } from './live.mjs';
import { Server } from './server.mjs';

const MESSAGE = '18f3a9c2d4e5b6a7';
const FILE = '1xQ7rT9aBcDeFgHiJkLmNoPqRsTuVwXyZ';
const EVENT = '5tq9v2k1m3n4p5q6r7s8t9u0v1';
const draft = {
  to: 'meera.iyer@example.org',
  subject: 'Quarterly plan – Q1',
  body: 'Hello Meera,\n\nThe plan is attached.\n\nPriya',
  cc: 'tomas.berg@example.org',
};

// One entry per tool, plus a few with the optional arguments that change the request.
export function wireCalls(workDir) {
  const notes = join(workDir, 'notes.txt');
  return [
    [
      'gmail_search_messages',
      { query: 'from:billing has:attachment', maxResults: 25, pageToken: 'tok+/=1' },
    ],
    ['gmail_get_message', { messageId: MESSAGE }],
    [
      'gmail_get_message',
      { messageId: MESSAGE, format: 'metadata', metadataHeaders: ['List-Id', 'References'] },
    ],
    ['gmail_get_messages_batch', { messageIds: [MESSAGE, '18f3a9c2d4e5b6a8'], format: 'minimal' }],
    ['gmail_get_thread', { threadId: MESSAGE, format: 'full' }],
    ['gmail_create_draft', draft],
    [
      'gmail_create_draft',
      {
        ...draft,
        bodyFormat: 'html',
        body: '<p>Hello <b>Meera</b></p>',
        threadId: MESSAGE,
        inReplyTo: '<a1@mail.example.org>',
        references: '<a0@mail.example.org> <a1@mail.example.org>',
        bcc: 'audit@example.org',
      },
    ],
    ['gmail_update_draft', { draftId: 'r-4301', ...draft }],
    ['gmail_get_draft', { draftId: 'r-4301' }],
    ['gmail_send_draft', { draftId: 'r-4301', confirm: true }],
    ['gmail_delete_draft', { draftId: 'r-4301' }],
    [
      'gmail_reply_in_thread',
      {
        threadId: MESSAGE,
        to: 'meera.iyer@example.org',
        subject: 'Re: Quarterly plan',
        body: 'Thanks, looks good.',
        inReplyTo: '<a1@mail.example.org>',
        references: '<a1@mail.example.org>',
      },
    ],
    [
      'gmail_reply_in_thread',
      {
        threadId: MESSAGE,
        to: 'meera.iyer@example.org',
        subject: 'Re: Quarterly plan',
        body: 'Sending now.',
        inReplyTo: '<a1@mail.example.org>',
        references: '<a1@mail.example.org>',
        sendImmediately: true,
        confirm: true,
      },
    ],
    ['gmail_list_labels', {}],
    [
      'gmail_modify_labels',
      { messageId: MESSAGE, addLabelIds: ['Label_12'], removeLabelIds: ['INBOX'] },
    ],
    [
      'gmail_batch_modify_labels',
      { messageIds: [MESSAGE, '18f3a9c2d4e5b6a8'], addLabelIds: ['Label_12'], confirm: true },
    ],
    [
      'gmail_create_label',
      {
        name: 'Clients/Acme',
        labelListVisibility: 'labelShowIfUnread',
        messageListVisibility: 'show',
        backgroundColor: '#16a765',
        textColor: '#ffffff',
      },
    ],
    [
      'gmail_update_label',
      { labelId: 'Label_12', name: 'Clients/Acme Ltd', labelListVisibility: 'labelHide' },
    ],
    ['gmail_delete_label', { labelId: 'Label_12', confirm: true }],
    ['gmail_mark_read_unread', { messageId: MESSAGE, markAsRead: true }],
    ['gmail_mark_read_unread', { messageId: MESSAGE, markAsRead: false }],
    ['gmail_archive', { messageId: MESSAGE }],
    ['gmail_trash', { messageId: MESSAGE, confirm: true }],
    ['gmail_untrash', { messageId: MESSAGE }],
    ['gmail_list_attachments', { messageId: MESSAGE }],
    [
      'gmail_get_attachment',
      { messageId: MESSAGE, filename: 'invoice.pdf', outputDir: join(workDir, 'out') },
    ],
    [
      'gmail_create_draft_with_attachment',
      {
        ...draft,
        attachments: [
          {
            filename: 'notes.txt',
            mimeType: 'text/plain',
            data: Buffer.from('inline notes').toString('base64'),
          },
        ],
      },
    ],
    [
      'gmail_create_draft_with_attachment',
      {
        ...draft,
        attachments: [{ filename: 'notes.txt', mimeType: 'text/plain', filePath: notes }],
      },
    ],
    ['gmail_list_filters', {}],
    [
      'gmail_create_filter',
      {
        criteria: {
          from: 'billing@vendor.example',
          hasAttachment: true,
          size: 1048576,
          sizeComparison: 'larger',
        },
        action: { addLabelIds: ['Label_12'], removeLabelIds: ['INBOX'] },
        confirm: true,
      },
    ],
    ['gmail_delete_filter', { filterId: 'ANe1BmjX', confirm: true }],
    ['gmail_get_vacation', {}],
    [
      'gmail_set_vacation',
      {
        enableAutoReply: true,
        responseSubject: 'Away until 5 January',
        responseBodyPlainText: 'Back on the 5th.',
        restrictToContacts: true,
        startTime: 1798761600000,
        endTime: 1799366400000,
        confirm: true,
      },
    ],
    [
      'gmail_bulk_save_attachments',
      { messageIds: [MESSAGE], outputDir: join(workDir, 'out'), filenamePrefix: 'inv' },
    ],
    ['drive_list_shared_drives', { pageSize: 10, pageToken: 'next/1' }],
    ['drive_search_files', { query: "quarterly 'plan'", maxResults: 15 }],
    [
      'drive_search_files',
      { query: 'content:budget name:2027', driveId: '0AFxSharedDrive', pageToken: 'p2' },
    ],
    ['drive_list_files', {}],
    ['drive_list_files', { folderId: '0AFolderPlans', maxResults: 5 }],
    ['drive_get_file', { fileId: FILE }],
    ['drive_get_file_content', { fileId: FILE, maxChars: 500 }],
    ['drive_get_full_file_content', { fileId: FILE }],
    ['drive_get_comments', { fileId: FILE, pageSize: 5, includeResolved: true }],
    ['drive_get_comment_replies', { fileId: FILE, commentId: 'AAABcd-123', pageSize: 3 }],
    [
      'drive_download_file',
      { fileId: FILE, outputDir: join(workDir, 'out'), exportMimeType: 'application/pdf' },
    ],
    [
      'drive_upload_file',
      {
        name: 'notes.txt',
        mimeType: 'text/plain',
        content: 'Meeting notes\nline two',
        parentFolderId: '0AFolderPlans',
      },
    ],
    [
      'drive_upload_file',
      { name: 'pixel.png', mimeType: 'image/png', content: 'iVBORw0KGgo=', isBase64: true },
    ],
    ['drive_upload_file', { name: 'notes-from-disk.txt', mimeType: 'text/plain', filePath: notes }],
    ['drive_create_folder', { name: 'Planning 2027', parentFolderId: '0AFolderPlans' }],
    ['drive_move_file', { fileId: FILE, newParentId: '0AFolderArchive' }],
    ['drive_copy_file', { fileId: FILE, name: 'Q3 roadmap (copy)' }],
    ['drive_rename_file', { fileId: FILE, name: 'Q3 roadmap v2' }],
    ['drive_trash_file', { fileId: FILE }],
    [
      'drive_share_file',
      {
        fileId: FILE,
        type: 'user',
        role: 'commenter',
        emailAddress: 'meera.iyer@example.org',
        sendNotification: false,
        confirm: true,
      },
    ],
    [
      'drive_share_file',
      { fileId: FILE, type: 'domain', role: 'reader', domain: 'example.org', confirm: true },
    ],
    [
      'drive_update_permissions',
      { fileId: FILE, permissionId: '0123456789', role: 'writer', confirm: true },
    ],
    ['calendar_list_calendars', { maxResults: 50, showHidden: true }],
    ['calendar_list_colors', {}],
    [
      'calendar_list_events',
      { timeMin: '2026-12-01T00:00:00Z', timeMax: '2026-12-31T00:00:00Z', maxResults: 20 },
    ],
    ['calendar_list_events', { calendarId: 'team@group.calendar.google.com', pageToken: 'pg2' }],
    ['calendar_get_event', { eventId: EVENT, calendarId: 'team@group.calendar.google.com' }],
    [
      'calendar_search_events',
      { query: 'design review', timeMin: '2026-12-01T00:00:00Z', maxResults: 5 },
    ],
    [
      'calendar_freebusy',
      {
        timeMin: '2026-12-24T00:00:00Z',
        timeMax: '2026-12-25T00:00:00Z',
        calendarIds: ['primary', 'meera.iyer@example.org'],
      },
    ],
    [
      'calendar_create_event',
      {
        summary: 'Design review',
        start: '2026-12-28T10:00:00+05:30',
        end: '2026-12-28T11:00:00+05:30',
        description: 'Walk through the API draft',
        location: 'Room 4',
        timeZone: 'Asia/Kolkata',
        colorId: 'Tomato',
        recurrence: ['RRULE:FREQ=WEEKLY;COUNT=4'],
      },
    ],
    [
      'calendar_create_event',
      {
        summary: 'Offsite',
        start: '2026-12-30',
        end: '2026-12-31',
        attendees: ['meera.iyer@example.org', 'tomas.berg@example.org'],
        meetingCode: 'abc-defg-hij',
        confirm: true,
      },
    ],
    [
      'calendar_update_event',
      {
        eventId: EVENT,
        summary: 'Design review (moved)',
        start: '2026-12-29T10:00:00+05:30',
        end: '2026-12-29T11:00:00+05:30',
        confirm: true,
      },
    ],
    ['calendar_update_event', { eventId: EVENT, colorId: '7' }],
    ['calendar_update_event', { eventId: EVENT, resetColor: true }],
    [
      'calendar_update_event',
      {
        eventId: EVENT,
        removeConferencing: true,
        start: '2026-12-30',
        end: '2026-12-31',
        confirm: true,
      },
    ],
    ['calendar_delete_event', { eventId: EVENT, confirm: true }],
    ['calendar_rsvp', { eventId: EVENT, response: 'tentative' }],
    [
      'calendar_move_event',
      { eventId: EVENT, destinationCalendarId: 'team@group.calendar.google.com' },
    ],
  ];
}

export async function wireScenario(homeDir, command, args, extraArgs = []) {
  seedHome(homeDir);
  const workDir = join(homeDir, 'work');
  mkdirSync(workDir, { recursive: true });
  writeFileSync(join(workDir, 'notes.txt'), 'Notes kept on disk.\nSecond line.\n');
  const server = new Server(command, [...extraArgs, ...args], homeDir);
  await server.initialize();
  const seen = [];
  for (const [name, toolArgs] of wireCalls(workDir)) {
    const before = server.sent.length;
    const reply = await server.tool(name, { accountId: 'work', ...toolArgs });
    await new Promise((resolve) => setTimeout(resolve, 20));
    seen.push({
      call: `${name} ${JSON.stringify(toolArgs).replaceAll(homeDir, '<home>')}`,
      requests: server.sent.slice(before),
      isError: reply.isError,
      text: reply.text.replaceAll(homeDir, '<home>'),
    });
  }
  server.close();
  return seen;
}
