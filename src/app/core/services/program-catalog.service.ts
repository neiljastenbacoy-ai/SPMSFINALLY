import { Injectable, signal } from '@angular/core';
import { doc, onSnapshot } from 'firebase/firestore';
import { PROGRAMS } from '../models/models';
import { firestore } from '../firebase.config';

@Injectable({ providedIn: 'root' })
export class ProgramCatalogService {
  readonly programs = signal<string[]>([...PROGRAMS]);

  constructor() {
    onSnapshot(
      doc(firestore, 'systemSettings', 'general'),
      () => this.programs.set([...PROGRAMS]),
      error => console.error('Unable to load the academic program catalog.', error)
    );
  }
}
