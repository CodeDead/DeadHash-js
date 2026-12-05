import { Component } from 'react';
import { Button, Card, Center, Stack, Text, Title } from '@mantine/core';

export class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  handleReload = () => {
    this.setState({ error: null });
    window.location.reload();
  };

  render() {
    if (this.state.error) {
      return (
        <Center mih="100vh" p="md">
          <Card withBorder maw={480} w="100%" p="lg">
            <Stack gap="md">
              <Title order={4}>{this.props.title ?? 'An error occurred'}</Title>
              <Text size="sm" c="dimmed" style={{ overflowWrap: 'anywhere' }}>
                {String(this.state.error)}
              </Text>
              <Button onClick={this.handleReload}>{this.props.reloadLabel ?? 'Reload'}</Button>
            </Stack>
          </Card>
        </Center>
      );
    }

    return this.props.children;
  }
}
