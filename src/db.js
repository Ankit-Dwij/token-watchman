import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { config } from './config.js';

mkdirSync(dirname(config.dbPath), { recursive: true });
const db = new Database(config.dbPath);
db.pragma('journal_mode = WAL');

db.exec(`
  CREATE TABLE IF NOT EXISTS accounts (
    handle TEXT PRIMARY KEY,
    last_tweet_id TEXT,
    added_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS subscriptions (
    chat_id TEXT NOT NULL,
    handle TEXT NOT NULL,
    added_at INTEGER NOT NULL,
    PRIMARY KEY (chat_id, handle)
  );

  CREATE INDEX IF NOT EXISTS idx_subscriptions_handle ON subscriptions(handle);
  CREATE INDEX IF NOT EXISTS idx_subscriptions_chat ON subscriptions(chat_id);
`);

const stmts = {
  upsertAccount: db.prepare('INSERT OR IGNORE INTO accounts (handle, added_at) VALUES (?, ?)'),
  deleteAccount: db.prepare('DELETE FROM accounts WHERE handle = ?'),
  listAccounts: db.prepare('SELECT handle, last_tweet_id, added_at FROM accounts ORDER BY handle'),
  setLastTweet: db.prepare('UPDATE accounts SET last_tweet_id = ? WHERE handle = ?'),

  addSub: db.prepare('INSERT OR IGNORE INTO subscriptions (chat_id, handle, added_at) VALUES (?, ?, ?)'),
  removeSub: db.prepare('DELETE FROM subscriptions WHERE chat_id = ? AND handle = ?'),
  removeAllForChat: db.prepare('DELETE FROM subscriptions WHERE chat_id = ?'),
  listForChat: db.prepare('SELECT handle FROM subscriptions WHERE chat_id = ? ORDER BY handle'),
  chatsForHandle: db.prepare('SELECT chat_id FROM subscriptions WHERE handle = ?'),
  countSubsForHandle: db.prepare('SELECT COUNT(*) AS n FROM subscriptions WHERE handle = ?'),
};

export const store = {
  // Subscribe a chat to a handle. Creates the account row if it doesn't exist.
  // Returns true if this is a new subscription for the chat.
  subscribe(chatId, handle) {
    const h = handle.toLowerCase();
    const now = Date.now();
    const tx = db.transaction(() => {
      stmts.upsertAccount.run(h, now);
      return stmts.addSub.run(String(chatId), h, now).changes > 0;
    });
    return tx();
  },

  // Unsubscribe a chat from a handle. If no chats remain subscribed, drops
  // the account row (and its last_tweet_id cursor) so we stop polling it.
  // Returns true if the chat actually had this subscription.
  unsubscribe(chatId, handle) {
    const h = handle.toLowerCase();
    const tx = db.transaction(() => {
      const removed = stmts.removeSub.run(String(chatId), h).changes > 0;
      const remaining = stmts.countSubsForHandle.get(h).n;
      if (remaining === 0) stmts.deleteAccount.run(h);
      return removed;
    });
    return tx();
  },

  // Drop every subscription belonging to chatId (used when bot is kicked/blocked).
  // Also cleans up account rows that no chat is watching anymore.
  purgeChat(chatId) {
    const tx = db.transaction(() => {
      stmts.removeAllForChat.run(String(chatId));
      // Garbage-collect orphan accounts
      db.exec(`
        DELETE FROM accounts
        WHERE handle NOT IN (SELECT DISTINCT handle FROM subscriptions);
      `);
    });
    tx();
  },

  listForChat(chatId) {
    return stmts.listForChat.all(String(chatId)).map((r) => r.handle);
  },

  // All accounts that any chat is subscribed to — the polling worklist.
  listAccountsToPoll() {
    return stmts.listAccounts.all();
  },

  chatsForHandle(handle) {
    return stmts.chatsForHandle.all(handle.toLowerCase()).map((r) => r.chat_id);
  },

  setLastTweet(handle, id) {
    stmts.setLastTweet.run(id, handle.toLowerCase());
  },
};
