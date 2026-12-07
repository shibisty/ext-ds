import type { FormsState } from './types';

export function defaultFormsState(): FormsState {
  return {
    activeProfileId: 'default',
    smartFill: false,
    mappings: {},
    profiles: [{
      id: 'default',
      name: 'Test user',
      variables: [
        { name: 'firstName', value: '{{random.firstName}}' },
        { name: 'lastName', value: '{{random.lastName}}' },
        { name: 'fullName', value: '{{firstName}} {{lastName}}' },
        { name: 'email', value: '{{firstName|lower}}.{{lastName|lower}}@example.com' },
        { name: 'username', value: '{{firstName|lower}}{{random.int(10,99)}}' },
        { name: 'password', value: 'Passw0rd!123' },
        { name: 'phone', value: '{{random.phone}}' },
        { name: 'company', value: '{{random.company}}' },
        { name: 'address', value: '{{random.street}}' },
        { name: 'city', value: '{{random.city}}' },
        { name: 'zip', value: '{{random.zip}}' },
        { name: 'country', value: '{{random.country}}' },
        { name: 'birthdate', value: '{{random.date(1980,2000)}}' },
        { name: 'message', value: '{{random.sentence}}' },
      ],
    }],
  };
}
