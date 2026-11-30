import type {
	IAuthenticateGeneric,
	Icon,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class FlowFormApi implements ICredentialType {
	name = 'flowFormApi';

	displayName = 'FlowForm API';

	icon: Icon = { light: 'file:../icons/flowform.svg', dark: 'file:../icons/flowform.dark.svg' };

	documentationUrl = 'https://github.com/Flowformhq/n8n-nodes-flowform#credentials';

	properties: INodeProperties[] = [
		{
			displayName: 'Base URL',
			name: 'baseUrl',
			type: 'string',
			default: '',
			required: true,
			placeholder: 'https://forms.example.com',
			description: 'URL of your FlowForm instance, without a trailing slash',
		},
		{
			displayName: 'API Token',
			name: 'apiToken',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			required: true,
			description:
				'Token from FlowForm Admin > API Tokens. Needs forms:read, submissions:read and webhooks:manage.',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				Authorization: '=Bearer {{$credentials.apiToken}}',
				Accept: 'application/json',
			},
		},
	};

	test: ICredentialTestRequest = {
		request: {
			baseURL: '={{$credentials.baseUrl.replace(/\\/+$/, "")}}',
			url: '/api/v1/forms',
			method: 'GET',
		},
	};
}
