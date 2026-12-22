import assert from 'node:assert/strict';
import test from 'node:test';
import { createAppStore, createInitialAppState, shallowEqual } from '../src/store/app/AppStoreContext';

test('app store notifies subscribers only when a reducer changes state', () => {
  const store = createAppStore(createInitialAppState());
  let notifications = 0;
  const unsubscribe = store.subscribe(() => { notifications += 1; });
  const initialState = store.getState();

  store.dispatch({ type: 'ui/setTheme', theme: 'light' });
  store.dispatch({ type: 'database/update', updater: (database) => database });
  store.dispatch({
    type: 'operations/setTicketQuery',
    updater: (query) => ({ ...query }),
  });

  assert.equal(store.getState(), initialState);
  assert.equal(notifications, 0);

  store.dispatch({ type: 'ui/setTheme', theme: 'dark' });
  assert.notEqual(store.getState(), initialState);
  assert.equal(notifications, 1);
  assert.equal(store.getState().ui.theme, 'dark');
  unsubscribe();
});

test('shallow selector equality ignores recreated flat objects but detects changed values', () => {
  assert.equal(shallowEqual({ theme: 'dark', ready: true }, { theme: 'dark', ready: true }), true);
  assert.equal(shallowEqual({ theme: 'dark' }, { theme: 'light' }), false);
});

test('modal actions have one source of truth and preserve unrelated domain slices', () => {
  const store = createAppStore(createInitialAppState());
  const initialOperations = store.getState().operations;

  store.dispatch({ type: 'ui/setNewTicketOpen', open: true });
  assert.equal(store.getState().ui.modal, 'new-ticket');
  assert.equal(store.getState().ui.modalTicketId, null);
  assert.equal(store.getState().operations, initialOperations);

  const openedState = store.getState();
  store.dispatch({ type: 'ui/setNewTicketOpen', open: true });
  assert.equal(store.getState(), openedState);

  store.dispatch({ type: 'ui/setNewTicketOpen', open: false });
  assert.equal(store.getState().ui.modal, null);
  assert.equal(store.getState().operations, initialOperations);
});
