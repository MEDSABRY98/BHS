// Data shared by the three paper forms (employee block).

export interface PaperEmployee {
  EMP_ID: string;
  EMP_NAME: string;
  DEPARTMENT: string;
  JOB_TITLE: string;
}

export const emptyEmployee = (): PaperEmployee => ({ EMP_ID: '', EMP_NAME: '', DEPARTMENT: '', JOB_TITLE: '' });
