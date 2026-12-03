interface GoogleCredentialResponse {
  credential: string;
}

interface GoogleIdentityId {
  initialize(options: {
    client_id: string;
    callback: (response: GoogleCredentialResponse) => void;
  }): void;
  renderButton(
    element: HTMLElement,
    options: {
      type: 'standard';
      theme: 'outline';
      size: 'large';
      text: 'continue_with';
      width: number;
    },
  ): void;
}

interface Window {
  google?: {
    accounts: {
      id: GoogleIdentityId;
    };
  };
}
