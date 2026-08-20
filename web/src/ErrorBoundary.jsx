import { Component } from 'react';

// A crash inside one page shouldn't take the whole app down until a manual reload - without
// this, React 18 unmounts the entire root on any uncaught render error, so even client-side
// navigation to a working page stays blank.
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error('Panel page crashed:', error, info);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="card" style={{ margin: 24 }}>
          <h3>Эта страница сломалась</h3>
          <div className="hint" style={{ marginBottom: 12 }}>{String(this.state.error.message || this.state.error)}</div>
          <button className="btn primary small" onClick={() => this.setState({ error: null })}>
            Попробовать снова
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
