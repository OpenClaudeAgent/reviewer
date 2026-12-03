import { render } from 'preact';
import { App } from './App';
import './theme.css';
import { createBrowserSession } from './composition';

render(<App session={createBrowserSession()} />, document.getElementById('app')!);
